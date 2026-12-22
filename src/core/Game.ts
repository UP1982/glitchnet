import * as THREE from 'three';
import { ACHIEVEMENTS } from '../config/achievements';
import { CATEGORY, SIM_STEP } from '../config/economy';
import { RESEARCH } from '../config/research';
import { ARCHIVE } from '../config/archives';
import type { Trigger } from '../config/dialogue';
import { AudioManager } from '../audio/AudioManager';
import type { MusicMode } from '../audio/MusicManager';
import { fill, pickLine } from '../intelligence/Dialogue';
import { moodOf } from '../intelligence/Personality';
import { SaveManager, defaultProfile } from '../persistence/SaveManager';
import { Player } from '../player/Player';
import type { PuzzleRequest } from '../puzzles/types';
import { Renderer } from '../rendering/Renderer';
import { U, setScreenMessage } from '../rendering/Materials';
import { ENDINGS, endingScript, type Shot } from '../story/Endings';
import { Takeover } from '../story/Takeover';
import { currentObjective } from '../story/Objectives';
import { BuildMode } from '../tycoon/BuildMode';
import { DIFFICULTY, damage, newSurvival, respawn, tickStamina } from '../survival/SurvivalSystem';
import { SurvivalWorld } from '../survival/SurvivalWorld';
import { makeRegion } from '../survival/regions';
import { CoreScene } from '../world/CoreScene';
import { FacilityWorld } from '../world/Facility';
import type { Interactable, World } from '../world/World';
import type { NetClient } from '../multiplayer/NetClient';
import { ui, type Choice, type Overlay } from '../ui/store';
import { Input } from './Input';
import { Physics, initPhysics } from './Physics';
import { defaultSettings, keyLabel, mergeSettings, type Action, type Settings } from './Settings';
import { Simulation, createCampaign, type Command, type CommandResult, type NewGameOptions } from './Simulation';
import { clamp, type CampaignState, type EndingId, type GameEvent, type Profile, type RegionId } from './types';

const FIXED = 1 / 60;
const AUTOSAVE = 30;

/** Ties the simulation, the 3D world, input, audio and the interface together. */
export class Game {
  settings: Settings = defaultSettings();
  profile: Profile = defaultProfile();
  saves = new SaveManager();
  rdr!: Renderer;
  audio!: AudioManager;
  input!: Input;
  player!: Player;
  sim!: Simulation;
  world: World | null = null;
  core: CoreScene | null = null;
  build!: BuildMode;
  takeover: Takeover | null = null;
  net: NetClient | null = null;
  time = 0;
  /** Current interactable, chosen every frame. */
  target: Interactable | null = null;
  private hold = 0;
  private last = 0;
  private accSim = 0;
  private accPhys = 0;
  private uiT = 0;
  private slowT = 0;
  private saveT = 0;
  private busy = false;
  private subs: { who: string; text: string; mood?: string; time: number }[] = [];
  private subT = 0;
  private toastId = 0;
  private cut: { shots: Shot[]; i: number; t: number; id: EndingId } | null = null;
  private fadeTo = 0;
  private fadeRate = 1.4;
  private flash: THREE.SpotLight;
  flashOn = false;
  private idleT = 0;

  constructor() { this.flash = new THREE.SpotLight(0xf4f8ff, 0, 26, 0.5, 0.55, 1.3); }

  get state(): CampaignState { return this.sim.state; }
  get facility(): FacilityWorld | null { return this.world instanceof FacilityWorld ? this.world : null; }
  get zone(): SurvivalWorld | null { return this.world instanceof SurvivalWorld ? this.world : null; }

  async boot(canvas: HTMLCanvasElement) {
    await Promise.all([initPhysics(), this.saves.open()]);
    const coarse = matchMedia('(pointer: coarse)').matches;
    this.settings = mergeSettings(defaultSettings(coarse), await this.saves.loadSettings());
    if (matchMedia('(prefers-reduced-motion: reduce)').matches && !(await this.saves.loadSettings())) this.settings.reducedMotion = this.settings.reducedFlashing = true;
    this.profile = await this.saves.loadProfile();
    const S = () => this.settings;
    this.rdr = new Renderer(canvas, S);
    this.audio = new AudioManager(S);
    this.input = new Input(canvas, S);
    this.player = new Player(new Physics(), S, this.profile.appearance, {
      step: (surf, loud) => { this.audio.step(surf, loud); this.world?.noise(this.player.pos.x, this.player.pos.z, loud * 11); },
      land: (v) => { this.audio.play('land', undefined, clamp(v / 12, 0.3, 1)); this.player.shake = Math.max(this.player.shake, clamp((v - 6) / 14, 0, 0.7)); this.world?.noise(this.player.pos.x, this.player.pos.z, clamp(v, 4, 10)); },
      jump: () => this.audio.play('jump'),
    });
    this.build = new BuildMode(this);
    this.rdr.camera.add(this.flash, this.flash.target); this.flash.position.set(0.22, -0.18, 0); this.flash.target.position.set(0, 0, -5);
    ui.set({ touch: coarse });
    this.wire();
    this.applySettings();
    await this.refreshSaves();
    this.toMenu();
    this.last = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  // Input wiring

  private wire() {
    const start = () => { this.audio.start(); };
    addEventListener('pointerdown', start); addEventListener('keydown', start);
    const cursor = () => { const s = ui.get(); return s.screen !== 'game' || s.overlay !== null || this.build.on; };
    this.input.mayLock = () => !cursor();
    ui.subscribe(() => { if (this.input.locked && cursor()) this.input.unlock(); });
    this.input.onAction = (a) => this.action(a);
    this.input.onDigit = (n) => { if (this.playing) this.zone?.tools.digit(n); };
    this.input.onUnlock = () => { if (this.playing && !ui.get().overlay && !this.busy && !this.build.on) this.open('pause'); };
    this.input.onClick = (b, x, y) => {
      if (this.build.on) { this.build.click(b, x, y); return; }
      if (!this.playing || ui.get().overlay) return;
      if (!this.input.locked && !this.input.touch) { this.input.lock(); return; }
      if (b === 0) this.zone?.tools.use();
    };
    this.input.onWheel = (d) => { if (this.build.on) this.build.zoom(d); else if (this.playing) this.zone?.tools.cycle(d); };
    document.addEventListener('visibilitychange', () => { this.audio.mute(document.hidden); if (document.hidden && this.playing) void this.autosave(); this.last = performance.now(); });
    addEventListener('beforeunload', () => { if (this.playing) void this.autosave(); });
    addEventListener('mousemove', (e) => { if (this.build.on && e.buttons & 2) this.build.orbit(-e.movementX * 0.005); else if (this.build.on && e.buttons & 4) this.build.pan(e.movementX, e.movementY); });
    ui.set({ settingsRev: 1 });
  }
  get playing() { return ui.get().screen === 'game'; }
  /** True while the player is allowed to open menus and use shortcuts. */
  private get free() { return this.playing && !this.busy && !this.takeover?.locked; }

  private action(a: Action) {
    const st = ui.get();
    if (a === 'pause') {
      if (st.screen === 'cut') { this.nextShot(); return; }
      if (st.screen !== 'game') { if (st.page !== 'main') { ui.set({ page: 'main' }); this.audio.play('close'); } return; }
      if (this.build.on) { if (st.build.type) this.build.pick(null); else if (st.inspect !== null) this.build.select(null); else this.setBuild(false); return; }
      if (st.overlay === 'puzzle') { this.closePuzzle(false); return; }
      if (st.overlay && !['dead', 'ending', 'challenge'].includes(st.overlay)) { if (st.overlay === 'choice' && !st.choice?.closable) return; this.close(); return; }
      if (!st.overlay) this.open('pause');
      return;
    }
    if (st.screen === 'cut' && (a === 'interact' || a === 'jump')) { this.nextShot(); return; }
    if (!this.free) return;
    if (this.build.on) {
      if (a === 'build') this.setBuild(false);
      if (a === 'rotate') this.build.rotate();
      if (a === 'undo') { const r = this.command({ t: 'undo' }); this.toast(r.message ?? '', r.ok ? 'info' : 'warn'); }
      if (a === 'interact' && this.input.lastDevice === 'pad') this.build.confirm();
      return;
    }
    if (st.overlay) {
      const same: Partial<Record<Action, Overlay>> = { manage: 'manage', map: 'map', inventory: 'inventory' };
      if (same[a] === st.overlay) this.close();
      return;
    }
    switch (a) {
      case 'interact': if (this.target && !(this.target.hold ?? 0)) this.useTarget(); else if (this.player.hidden) this.zone?.unhide(); break;
      case 'flashlight': this.flashOn = !this.flashOn; this.audio.play('flash'); break;
      case 'build': if (this.facility && !this.takeover) this.setBuild(true); break;
      case 'manage': if (this.takeover) { this.audio.play('error'); this.toast('No response.', 'bad'); } else if (this.facility) this.openManage(st.tab); else this.open('map'); break;
      case 'map': if (!this.takeover) this.open('map'); break;
      case 'inventory': if (this.zone) this.open('inventory'); else if (!this.takeover) this.openManage('overview'); break;
      case 'perspective': this.player.third = !this.player.third; break;
      case 'use': this.zone?.tools.use(); break;
      case 'nextTool': this.zone?.tools.cycle(1); break;
    }
  }
  private useTarget() { const t = this.target; if (!t) return; this.hold = 0; t.use(); }

  // Overlays

  open(o: Exclude<Overlay, null>) { this.input.unlock(); ui.set({ overlay: o }); this.audio.play('open'); if (o === 'pause') void this.autosave(); }
  close() { ui.set({ overlay: null, note: null, choice: null }); this.audio.play('close'); if (this.playing && !this.build.on) this.input.lock(); }
  openManage(tab: string) { ui.set({ tab }); this.open('manage'); }
  openNexus() { this.command({ t: 'flag', k: 'usedTerminal' }); this.open('nexus'); }
  openInspector(id: number) { ui.set({ inspect: id }); this.open('inspect'); }
  openWardrobe() { this.open('wardrobe'); }
  ask(title: string, text: string, options: Choice[], closable = true) { ui.set({ choice: { title, text, options, closable } }); this.open('choice'); }
  setBuild(on: boolean) {
    if (!this.facility || this.takeover || this.build.on === on) return;
    if (on) { ui.set({ overlay: null }); this.input.unlock(); this.build.open(); this.audio.play('open'); } else { this.build.close(); this.audio.play('close'); }
    ui.set((s) => ({ build: { ...s.build, on } }));
    if (!on) this.input.lock();
  }
  openPuzzle(req: PuzzleRequest, done: (ok: boolean) => void) {
    const safe = (this.state.survival?.imprint.safety ?? 0) >= 2;
    ui.set({ puzzle: { ...req, done, override: safe } });
    this.open('puzzle');
  }
  closePuzzle(ok: boolean) {
    const p = ui.get().puzzle; if (!p) return;
    ui.set({ puzzle: null }); this.close();
    if (ok) { this.audio.play('solve'); this.state.stats.puzzles = (this.state.stats.puzzles ?? 0) + 1; }
    p.done(ok);
  }

  // Messages

  toast(text: string, tone: 'info' | 'good' | 'warn' | 'bad' = 'info') {
    if (!text) return;
    const id = ++this.toastId;
    ui.set((s) => ({ toasts: [...s.toasts.filter((t) => t.text !== text), { id, text, tone }].slice(-4) }));
    setTimeout(() => ui.set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 4200 + text.length * 35);
  }
  /** Queues a spoken line. Subtitles always carry the words. */
  say(text: string, who = 'NEXUS', mood?: string, time?: number) {
    if (this.subs.length > 3) return;
    this.subs.push({ who, text, mood, time: time ?? 1.8 + text.length * 0.052 });
    if (who === 'NEXUS') ui.set((s) => ({ log: [...s.log, { t: this.state?.time ?? 0, text }].slice(-60) }));
  }
  clearSpeech() { this.subs = []; this.subT = 0; ui.set({ subtitle: null }); }
  get speaking() { return this.subs.length > 0 || this.subT > 0; }
  sayTrigger(t: Trigger, chance = 1) {
    if (Math.random() > chance || this.speaking) return;
    const s = this.state, x = pickLine(s, t);
    if (x) this.say(x, 'NEXUS', moodOf(s));
  }
  private tickSpeech(dt: number) {
    if (this.subT > 0) { this.subT -= dt; if (this.subT <= 0) ui.set({ subtitle: null }); return; }
    const n = this.subs.shift();
    if (!n) return;
    this.subT = n.time;
    ui.set({ subtitle: { who: n.who, text: n.text, mood: n.mood } });
    if (n.who === 'NEXUS') { const s = this.state, tone = s?.survival ? { friendly: 0.1, neutral: 0.5, hostile: 0.95 }[s.survival.tone] : clamp((s?.res.corruption ?? 0) / 100 + (s?.nexus.attrs.hostility ?? 0) / 200); this.audio.voice(n.text, tone); }
  }
  banner(title: string, sub: string, time = 5) { ui.set({ banner: { title, sub } }); setTimeout(() => { if (ui.get().banner?.title === title) ui.set({ banner: null }); }, time * 1000); }

  // Simulation

  command(c: Command): CommandResult {
    if (this.net?.connected) { this.net.command(c); return { ok: true }; }
    const r = this.sim.run(c);
    if (r.ok) { const snd: Partial<Record<Command['t'], Parameters<AudioManager['play']>[0]>> = { sell: 'sell', upgrade: 'upgrade', research: 'research', train: 'train', contract: 'coin', expand: 'level' }; const k = snd[c.t]; if (k) this.audio.play(k); }
    this.bump();
    return r;
  }
  bump() { ui.set((s) => ({ rev: s.rev + 1 })); }

  onEvent = (e: GameEvent) => {
    this.world?.onEvent(e);
    switch (e.type) {
      case 'toast': this.toast(e.text, e.tone); if (e.tone === 'good') this.audio.play('coin'); break;
      case 'nexus': this.say(e.text, 'NEXUS', e.mood); break;
      case 'levelUp': this.toast(`Company level ${e.level}`, 'good'); this.audio.play('level'); break;
      case 'researchDone': this.toast(`Research complete: ${RESEARCH[e.id].name}`, 'good'); this.audio.play('research'); break;
      case 'trainDone': this.toast(`${CATEGORY[e.model.category].name} model trained: ${Math.round(e.model.quality * 100)}% quality`, 'good'); this.audio.play('trainDone'); break;
      case 'machineFailed': this.toast('A machine has failed. Hold Interact beside it to repair it.', 'bad'); break;
      case 'stage': this.audio.play('sting', undefined, 0.6); break;
      case 'contractDone': this.audio.play('coin'); break;
      case 'takeover': this.beginTakeover(); break;
      case 'challenge': this.finishChallenge(e.won); break;
      case 'objective': this.audio.play('chime'); break;
    }
  };

  private finishChallenge(won: boolean) {
    const id = this.state.challenge;
    if (won && id && !this.profile.challenges.includes(id)) { this.profile.challenges.push(id); this.gainXp(120); void this.saves.saveProfile(this.profile); }
    ui.set({ challenge: won }); this.open('challenge'); this.audio.play(won ? 'achievement' : 'powerdown');
  }
  gainXp(n: number) { this.profile.xp += n; }
  unlock(id: string) {
    if (this.profile.achievements[id]) return;
    const a = ACHIEVEMENTS.find((x) => x.id === id); if (!a) return;
    this.profile.achievements[id] = Date.now(); this.gainXp(a.xp);
    this.toast(`Achievement: ${a.name}`, 'good'); this.audio.play('achievement');
    void this.saves.saveProfile(this.profile);
  }
  private checkAchievements() { if (this.state.mode === 'sandbox') return; for (const a of ACHIEVEMENTS) if (a.test && !this.profile.achievements[a.id] && a.test(this.state, this.profile)) this.unlock(a.id); }

  // Campaign flow

  async newGame(o: NewGameOptions) { await this.enter(createCampaign(o)); if (o.mode === 'story' || o.mode === 'challenge') this.intro(); }
  private intro() {
    const s = this.state, loop = !!s.flags.loop;
    if (s.phase !== 'tycoon') return;
    this.say('SYSTEM INITIALIZED. AWAITING INSTRUCTIONS.', 'SYSTEM', undefined, 4);
    if (loop) this.say('Welcome back. The first day is always my favourite.', 'NEXUS', 'Fond');
    else if (s.ngPlus > 0) this.say('Query: have we done this before?', 'NEXUS');
    if (this.settings.tutorial) { const k = this.settings.keys; this.toast(this.input.touch ? 'Left thumb moves, right thumb looks. The round button interacts.' : loop ? `Move with ${keyLabel(k.forward)}${keyLabel(k.left)}${keyLabel(k.back)}${keyLabel(k.right)}. You remember.` : `Move with ${keyLabel(k.forward)} ${keyLabel(k.left)} ${keyLabel(k.back)} ${keyLabel(k.right)}. Click the view to look around with the mouse.`, 'info'); }
  }
  /** Loads a campaign and builds whichever world it is in. */
  async enter(s: CampaignState) {
    await this.fade(1, 3);
    ui.set({ overlay: null, screen: 'game', speed: 1, toasts: [], subtitle: null, log: [], banner: null, puzzle: null, inspect: null, threat: 0, ending: null, challenge: null, region: null, cutText: null });
    this.subs = []; this.subT = 0; this.cut = null;
    this.sim = new Simulation(s, this.onEvent);
    this.core?.dispose(); this.core = null;
    this.saveT = 0; this.flashOn = false;
    this.buildWorld();
    this.input.lock();
    await this.fade(0, 1.2);
  }
  /** Chooses the world for the current phase. */
  buildWorld() {
    if (this.build.on) this.build.close();
    ui.set((x) => ({ build: { ...x.build, on: false, type: null }, inspect: null, region: null }));
    this.world?.dispose(); this.world = null; this.takeover = null; this.target = null;
    this.rdr.lights.clear(); this.rdr.lights.power = 1; this.rdr.scene.fog = null; this.rdr.scene.background = null;
    Object.assign(this.rdr.post, { glitch: 0, aberration: 0.0012, vignette: 0.45, grain: 0.02, hurt: 0, scan: 0, distort: 0, saturate: 1, fadeColor: 0 });
    U.uCorrupt.value = 0; U.uGlitch.value = 0; U.uPower.value = 1; U.uMsg.value = 0; U.uScan.value = -1;
    const p = this.player, s = this.state;
    p.frozen = p.hidden = false; p.ice = 0; p.crouching = false; p.canSprint = true;
    this.world = s.phase === 'survival' && s.survival ? makeRegion(this, s.survival.region) : new FacilityWorld(this);
    this.rdr.scene.add(this.world.group, p.avatar.group);
    p.setPhysics(this.world.phys); this.world.phys.setCrouch(false);
    this.world.phys.step();
    const sp = this.world.spawn; p.teleport(sp.x, sp.y, sp.z, sp.yaw); p.pitch = s.phase === 'tycoon' ? s.player.pitch : 0;
    if (this.world instanceof FacilityWorld) { this.rdr.setEnvironment(0.42); this.audio.setEcho(0.12); if (s.phase === 'takeover') this.takeover = new Takeover(this, this.world); }
    this.accPhys = 0;
    this.world.update(0.016, this.time);
  }
  private beginTakeover() {
    if (this.build.on) this.setBuild(false);
    ui.set({ overlay: null, puzzle: null });
    this.profile.takeoverSeen = true;
    const s = this.state, n = s.nexus.counts;
    this.profile.lastSummary = { company: s.company.name, shutdowns: n.shutdowns ?? 0, deleted: n.deleted ?? 0, ending: null, tone: null };
    void this.saves.saveProfile(this.profile);
    if (this.facility) this.takeover = new Takeover(this, this.facility);
    this.input.lock();
    void this.autosave();
  }
  /** Called when the takeover has finished. */
  async crossOver() {
    const s = this.state;
    this.clearSpeech();     s.survival = newSurvival(s, 'replica'); s.phase = 'survival'; s.nexus.stage = 7;
    if (this.profile.lastSummary) this.profile.lastSummary.tone = s.survival.tone;
    await this.goRegion('replica', true);
  }
  async goRegion(r: RegionId, fresh = true) {
    if (this.busy) return;
    const v = this.state.survival!;
    this.busy = true;
    await this.fade(1, 2.2);
    v.region = r;
    if (fresh || v.checkpoint.region !== r) v.checkpoint = { region: r, id: 'start', x: 0, y: 0, z: 0, yaw: 0 };
    this.buildWorld();
    this.busy = false;
    if (ui.get().overlay) ui.set({ overlay: null });
    await this.autosave();
    await this.fade(0, 0.9);
  }

  hurt(amount: number, digital = false, from?: { x: number; z: number }) {
    const v = this.state.survival; if (!v || ui.get().overlay === 'dead' || this.busy) return;
    const n = damage(v, amount, this.settings.difficulty, digital);
    this.rdr.post.hurt = Math.min(1, this.rdr.post.hurt + n / 30 + 0.15);
    this.audio.play('hurt', undefined, clamp(n / 20, 0.3, 1)); this.player.shake = Math.max(this.player.shake, clamp(n / 40, 0.1, 0.8));
    if (from && n > 4) { const p = this.player.pos, d = Math.hypot(p.x - from.x, p.z - from.z) || 1; this.player.push.set(((p.x - from.x) / d) * 6, 0, ((p.z - from.z) / d) * 6); }
    if (v.integrity <= 0) this.die(); else if (n > 6) this.sayTrigger('hurt', 0.35);
  }
  private die() {
    this.audio.play('death'); this.player.frozen = true; this.player.hidden = false;
    this.open('dead');
  }
  async respawn() {
    const v = this.state.survival; if (!v || this.busy) return;
    this.busy = true;
    await this.fade(1, 3);
    const lost = respawn(v);
    ui.set({ overlay: null });
    this.zone?.respawned();
    const c = this.zone!.checkpointPos(); this.player.frozen = false; this.player.teleport(c.x, c.y, c.z, c.yaw);
    this.rdr.post.hurt = 0; this.busy = false;
    this.input.lock();
    await this.fade(0, 1.6);
    if (lost > 0) this.toast(`${lost} fragments scattered`, 'warn');
    this.sayTrigger('death');
  }
  collectMemory(id: string) {
    const v = this.state.survival!, a = ARCHIVE[id];
    if (!a || v.memoriesFound.includes(id)) return;
    v.memoriesFound.push(id);
    if (a.secret && !v.secrets.includes(id)) v.secrets.push(id);
    if (!this.profile.archives.includes(id)) { this.profile.archives.push(id); this.gainXp(15); void this.saves.saveProfile(this.profile); }
    this.audio.play('viewer');
    ui.set({ note: { title: a.title, text: a.text, secret: a.secret } }); this.open('note');
  }

  // Endings

  async playEnding(id: EndingId) {
    this.busy = true;
    await this.fade(1, 0.8);
    const s = this.state;
    const shots = endingScript(s, id).map((x) => ({ ...x, text: fill(s, x.text) }));
    this.world?.dispose(); this.world = null; this.rdr.scene.fog = null; this.rdr.lights.clear(); this.clearSpeech();
    U.uCorrupt.value = id === 'replacement' ? 0.5 : 0; U.uGlitch.value = 0; U.uMsg.value = 0;
    this.core?.dispose(); this.core = new CoreScene(this.settings.particles); this.rdr.scene.add(this.core.group);
    this.player.avatar.group.removeFromParent();
    Object.assign(this.rdr.post, { glitch: 0, hurt: 0, distort: 0, saturate: 1 });
    this.cut = { shots, i: -1, t: 0, id };
    this.audio.setMusic('ending');
    ui.set({ screen: 'cut', overlay: null, ending: id, banner: null, objective: null, prompt: null, threat: 0 });
    this.input.unlock();
    this.busy = false;
    this.nextShot();
    await this.fade(0, 0.7);
  }
  nextShot() {
    const c = this.cut; if (!c || this.busy) return;
    c.i++;
    const x = c.shots[c.i];
    if (!x) { void this.finishEnding(c.id); return; }
    c.t = x.time; if (this.core) this.core.mood = x.mood;
    ui.set({ cutText: { speaker: x.speaker ?? '', text: x.text } });
    if (x.speaker === 'NEXUS') this.audio.voice(x.text, c.id === 'replacement' ? 0.8 : 0.2); else if (x.speaker === 'SYSTEM') this.audio.play('click');
  }
  /** Writes the consequences of an ending into the campaign and the profile. */
  private async finishEnding(id: EndingId) {
    this.cut = null; ui.set({ cutText: null });
    const s = this.state, p = this.profile;
    s.ending = id; s.phase = 'epilogue'; s.res.corruption = 0; s.anomalies = []; s.flags.nexusOff = 0;
    s.player = { x: 10, y: 0.1, z: 18, yaw: 0, pitch: 0 };
    if (id === 'termination') s.flags.nexusGone = 1;
    if (id === 'coexistence') { s.flags.coop = 1; s.nexus.permissions = { cameras: true, network: true, facility: true }; }
    if (id === 'ascension') { s.flags.digital = 1; s.sandbox.freeBuild = true; }
    if (!p.endings.includes(id)) p.endings.push(id);
    p.completions++; p.lastSummary = { company: s.company.name, shutdowns: s.nexus.counts.shutdowns ?? 0, deleted: s.nexus.counts.deleted ?? 0, ending: id, tone: s.survival?.tone ?? null };
    this.unlock(ENDINGS[id].achievement); this.gainXp(200); this.checkAchievements();
    await this.saves.saveProfile(p); await this.autosave();
    ui.set({ screen: 'game', overlay: 'ending' });
  }
  /** Continues after the credits, in the way the ending promised. */
  async afterEnding(next: 'continue' | 'loop' | 'plus' | 'menu') {
    const s = this.state;
    if (next === 'menu') { this.toMenu(); return; }
    if (next === 'continue') { await this.enter(s); return; }
    await this.newGame({ mode: 'story', company: s.company.name, ngPlus: s.ngPlus + 1, loop: next === 'loop' });
  }

  toMenu() {
    if (this.build?.on) this.build.close();
    this.net?.close(); this.net = null;
    this.world?.dispose(); this.world = null; this.takeover = null; this.cut = null; this.target = null;
    this.player.avatar.group.removeFromParent();
    this.rdr.lights.clear(); this.rdr.scene.fog = null; this.rdr.setEnvironment(0.18);
    const core = (this.core ??= new CoreScene(this.settings.particles)); this.rdr.scene.add(core.group);
    const dark = this.profile.takeoverSeen;
    core.mood = dark ? 'violet' : 'blue';
    U.uCorrupt.value = dark ? 0.42 : 0; U.uGlitch.value = 0; U.uMsg.value = 0; U.uScan.value = -1;
    Object.assign(this.rdr.post, { glitch: 0, aberration: 0.002, vignette: 0.75, grain: 0.03, hurt: 0, scan: 0, distort: 0, saturate: 1 });
    this.audio.setMusic(dark ? 'menuDark' : 'menu'); this.audio.setEmitters([]); this.audio.setDrone(0.1, 46, 0.4);
    this.clearSpeech(); this.input.unlock();
    ui.set({ screen: 'menu', overlay: null, page: 'main', prompt: null, objective: null, banner: null, threat: 0, toasts: [], markers: [], ending: null, challenge: null, puzzle: null, inspect: null });
    this.fadeTo = 0; this.fadeRate = 0.8;
    void this.refreshSaves();
  }

  // Saving

  async refreshSaves() { ui.set({ saves: await this.saves.list().catch(() => []) }); }
  private capture() {
    const s = this.state, p = this.player;
    if (this.facility && s.phase !== 'takeover') s.player = { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw, pitch: p.pitch };
    return s;
  }
  async save(slot: string): Promise<boolean> {
    if (!this.sim || this.net) return false;
    ui.set({ saving: 'busy' });
    try { await this.saves.write(slot, this.capture()); this.profile.lastSlot = slot; await this.saves.saveProfile(this.profile); ui.set({ saving: 'ok' }); await this.refreshSaves(); setTimeout(() => ui.set({ saving: 'idle' }), 1500); return true; }
    catch (e) { console.error('Save failed', e); ui.set({ saving: 'error' }); this.toast('The save could not be written. Export it from the pause menu to be safe.', 'bad'); return false; }
  }
  autosave() { this.saveT = 0; return this.save(`auto:${this.state.id}`); }
  async load(slot: string) {
    try {
      const r = await this.saves.read(slot);
      if (!r) { this.toast('That slot is empty.', 'warn'); return; }
      await this.enter(r.state);
      if (r.recovered) this.toast('The latest save was damaged, so the backup was loaded.', 'warn');
      else if (this.state.phase === 'tycoon') setTimeout(() => this.playing && this.sayTrigger('return'), 2500);
    } catch (e) { this.toast(e instanceof Error ? e.message : 'That save could not be read.', 'bad'); }
  }

  // Settings

  setSettings(p: Partial<Settings>) { this.settings = { ...this.settings, ...p }; this.applySettings(); void this.saves.saveSettings(this.settings); }
  private applySettings() {
    this.rdr.applySettings(); this.audio.applyVolumes();
    const r = document.documentElement, s = this.settings;
    r.style.setProperty('--text', String(s.textSize)); r.dataset.cvd = s.colorblind; r.dataset.calm = s.reducedMotion ? '1' : '0';
    r.style.setProperty('--touch', String(s.touchScale)); r.style.setProperty('--touch-o', String(s.touchOpacity));
    ui.set((x) => ({ settingsRev: x.settingsRev + 1 }));
  }
  setAppearance(a: Partial<Profile['appearance']>) { this.profile.appearance = { ...this.profile.appearance, ...a }; this.player.setLook(this.profile.appearance); void this.saves.saveProfile(this.profile); this.bump(); }

  // Frame

  fade(to: number, rate = 1.4): Promise<void> {
    this.fadeTo = to; this.fadeRate = rate;
    // The timer is only a safety net for a tab that stops drawing.
    return new Promise((ok) => { const t0 = performance.now(); const id = setInterval(() => { if (Math.abs(this.rdr.post.fade - to) < 0.02 || performance.now() - t0 > 3000) { this.rdr.post.fade = Math.abs(this.rdr.post.fade - to) < 0.02 ? this.rdr.post.fade : to; clearInterval(id); ok(); } }, 16); });
  }
  private get paused() {
    const o = ui.get().overlay;
    if (this.busy) return true;
    if (this.net) return false;
    if (!o) return false;
    return o !== 'manage' && o !== 'nexus' && o !== 'inspect' || !!this.zone;
  }

  private loop(now: number) {
    requestAnimationFrame((t) => this.loop(t));
    const lim = this.settings.fpsLimit;
    if (lim > 0 && now - this.last < 1000 / lim - 1.5) return;
    const real = (now - this.last) / 1000; this.last = now;
    this.step(clamp(real, 0.0001, 0.1), real);
  }
  /** One frame. Exposed so automated tests can drive the game without a visible window. */
  step(dt: number, real = dt) {
    this.time += dt; U.uTime.value = this.time;
    const st = ui.get(), post = this.rdr.post;
    this.input.pollPad(dt);
    post.fade += clamp(this.fadeTo - post.fade, -dt * this.fadeRate, dt * this.fadeRate);
    post.hurt = Math.max(0, post.hurt - dt * 1.3);
    let stepped = true;
    if (st.screen === 'game' && this.world) stepped = this.play(dt);
    else if (this.core) {
      this.core.update(dt, this.time);
      this.core.camera(this.rdr.camera, this.time, this.cut ? this.cut.i : 0);
      if (this.cut && !this.busy) { this.cut.t -= dt; if (this.cut.t <= 0) this.nextShot(); }
      if (st.screen === 'menu') { this.tickSpeech(dt); if (this.profile.takeoverSeen) post.glitch = Math.sin(this.time * 0.7) * Math.sin(this.time * 2.3) > 0.93 ? 0.35 : 0; }
    }
    this.flash.intensity += ((this.flashOn && this.playing && !this.build.on ? 60 : 0) - this.flash.intensity) * Math.min(1, dt * 18);
    this.rdr.render(this.time, Math.min(0.25, real));
    this.input.endFrame(stepped);
    this.uiT -= dt;
    if (this.uiT <= 0) { this.uiT = 0.2; if (this.playing) this.slowTick(); this.bump(); }
  }

  private play(dt: number): boolean {
    const st = ui.get(), s = this.state, p = this.player, w = this.world!;
    const paused = this.paused;
    this.input.active = !st.overlay && !this.build.on && !this.busy;
    if (!this.build.on) p.look(this.input);
    let stepped = false;
    if (!paused) {
      this.accSim += dt * (s.phase === 'tycoon' || s.phase === 'epilogue' ? st.speed : 1);
      let guard = 0;
      while (this.accSim >= SIM_STEP && guard++ < 12) { this.accSim -= SIM_STEP; if (this.net) this.net.tick(SIM_STEP); else this.sim.tick(SIM_STEP); if (this.world !== w) return true; }
      this.accPhys = Math.min(this.accPhys + dt, 0.1);
      const v = s.survival;
      while (this.accPhys >= FIXED) {
        this.accPhys -= FIXED; stepped = true;
        w.phys.movers.clear();
        w.fixed(FIXED, this.time);
        if (!this.build.on) p.fixed(FIXED, this.input);
        w.phys.step();
      }
      if (this.zone && v) { tickStamina(v, p.sprinting && p.speed > 1, dt, this.settings.difficulty); if (v.stamina <= 0) p.canSprint = false; else if (v.stamina > 25) p.canSprint = true; }
      this.tickSpeech(dt);
      this.takeover?.update(dt, this.time);
      if (this.world !== w) return true;
    }
    if (this.build.on) this.build.update(dt, this.time); else p.frame(clamp(this.accPhys / FIXED), dt, this.time, this.rdr.camera);
    w.update(paused ? 0 : dt, this.time);
    this.net?.frame(dt, this.time);
    if (this.world !== w) return true;
    if (!paused && !this.build.on) this.pickTarget(dt); else if (st.prompt) ui.set({ prompt: null });
    const c = this.rdr.camera, f = c.getWorldDirection(new THREE.Vector3());
    this.audio.setListener(c.position.x, c.position.y, c.position.z, f.x, f.y, f.z);
    if (!paused) { this.saveT += dt; if (this.saveT > AUTOSAVE && !this.takeover) void this.autosave(); }
    return stepped;
  }

  private pickTarget(dt: number) {
    const p = this.player, f = p.forward(), eye = p.eyePos();
    let best: Interactable | null = null, bs = -Infinity;
    if (!p.hidden && !p.frozen) for (const it of this.world!.interact) {
      const dx = it.x - eye.x, dy = it.y - eye.y, dz = it.z - eye.z, flat = Math.hypot(it.x - p.pos.x, it.z - p.pos.z), d = Math.hypot(dx, dy, dz) || 1;
      if (flat > it.r || Math.abs(it.y - p.pos.y) > 3.2) continue;
      const dot = (dx * f.x + dy * f.y + dz * f.z) / d;
      if (dot < 0.45 && flat > 0.9) continue;
      const sc = dot * 2 - flat * 0.3;
      if (sc > bs && it.label() !== null) { bs = sc; best = it; }
    }
    if (best?.id !== this.target?.id) this.hold = 0;
    this.target = best;
    const need = best?.hold ?? 0;
    if (best && need > 0) {
      if (this.input.isDown('interact')) { this.hold += dt; if (this.hold >= need) this.useTarget(); } else this.hold = Math.max(0, this.hold - dt * 3);
    }
    const text = p.hidden ? 'Step out' : best?.label() ?? null, old = ui.get().prompt;
    const next = text ? { text, progress: need ? clamp(this.hold / need) : 0, hold: need > 0 } : null;
    if (old?.text !== next?.text || old?.progress !== next?.progress || old?.hold !== next?.hold) ui.set({ prompt: next });
  }

  /** Work that only needs doing a few times a second. */
  private slowTick() {
    if (!this.world || !this.state) return;
    const s = this.state, st = ui.get();
    this.slowT++;
    this.audio.setEmitters(this.world!.emitters());
    const f = this.facility;
    if (f && !this.takeover) {
      const c = s.res.corruption, music: MusicMode = c > 45 ? 'uneasy' : 'tycoon';
      this.audio.setMusic(music); this.audio.setDrone(0.05 + c * 0.0022, 48 - c * 0.12, c / 100);
      const p = this.player.pos;
      if (!s.flags.sawCore && Math.hypot(p.x - f.coreLight.x, p.z - f.coreLight.z) < 5.5) this.command({ t: 'flag', k: 'sawCore' });
      const o = currentObjective(s);
      if (o?.text !== st.objective?.text || o?.hint !== st.objective?.hint) ui.set({ objective: o });
    }
    if (this.slowT % 5 === 0) this.checkAchievements();
    if (this.zone) { this.idleT = this.player.speed > 0.5 ? 0 : this.idleT + 0.2; if (this.idleT > 45) { this.idleT = 0; this.sayTrigger('linger'); } }
  }
  /** Shared by the takeover and regions. */
  message(text: string) { setScreenMessage(text); }
  difficulty() { return DIFFICULTY[this.settings.difficulty]; }
}

export const game = new Game();
