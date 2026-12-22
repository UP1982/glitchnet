import type { Action, Settings } from './Settings';

/** Keyboard, mouse, touch and gamepad merged into one set of actions. */
export class Input {
  private held = new Set<string>();
  private hits = new Set<Action>();
  private virtual = new Set<Action>();
  private sprintOn = false;
  private crouchOn = false;
  lookX = 0;
  lookY = 0;
  /** Analog move from touch or a stick, -1 to 1. */
  stick = { x: 0, y: 0 };
  private pad = { x: 0, y: 0 };
  private padHeld = new Set<Action>();
  locked = false;
  touch = false;
  /** When false, the game ignores movement and look. Menus set this. */
  active = false;
  lastDevice: 'keys' | 'touch' | 'pad' = 'keys';
  mouse = { x: 0, y: 0, down: false };
  onAction: (a: Action, e?: Event) => void = () => {};
  onDigit: (n: number) => void = () => {};
  onUnlock: () => void = () => {};
  onClick: (button: number, x: number, y: number) => void = () => {};
  onWheel: (d: number) => void = () => {};
  /** Set by the settings screen while it waits for a new key. */
  capture: ((code: string) => void) | null = null;
  constructor(private el: HTMLElement, private settings: () => Settings) {
    this.touch = matchMedia('(pointer: coarse)').matches;
    if (this.touch) this.lastDevice = 'touch';
    addEventListener('keydown', (e) => {
      if (this.capture) { e.preventDefault(); const c = this.capture; this.capture = null; c(e.code); return; }
      const typing = (e.target as HTMLElement)?.matches?.('input, textarea, select');
      if (typing && e.code !== 'Escape') return;
      const a = this.actionFor(e.code);
      if (a === 'manage' || (a && this.active) || (e.code === 'Space' && this.active)) e.preventDefault();
      if (e.repeat) return;
      this.lastDevice = 'keys';
      this.held.add(e.code);
      if (a) { this.hits.add(a); if (this.active) this.toggles(a); this.onAction(a, e); }
      if (/^Digit[1-9]$/.test(e.code)) this.onDigit(+e.code.slice(5));
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => { this.held.clear(); this.mouse.down = false; });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked, now = document.pointerLockElement === this.el;
      // Capturing the mouse takes a moment. If a menu opened meanwhile, give the cursor straight back.
      if (now && (!this.wanted || !this.mayLock())) { this.unlock(); return; }
      this.locked = now; if (was && !now) this.onUnlock();
    });
    addEventListener('mousemove', (e) => {
      this.mouse.x = e.clientX; this.mouse.y = e.clientY;
      // Browsers sometimes report one enormous delta when the pointer locks. Ignore it.
      if ((this.locked || (this.active && this.mouse.down && !this.touch)) && Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) this.look(e.movementX, e.movementY);
    });
    this.el.addEventListener('mousedown', (e) => { this.mouse.down = true; this.onClick(e.button, e.clientX, e.clientY); });
    addEventListener('mouseup', () => { this.mouse.down = false; });
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('wheel', (e) => this.onWheel(Math.sign(e.deltaY)), { passive: true });
  }
  private toggles(a: Action) {
    const s = this.settings();
    if (a === 'sprint' && s.toggleSprint) this.sprintOn = !this.sprintOn;
    if (a === 'crouch' && s.toggleCrouch) this.crouchOn = !this.crouchOn;
  }
  look(dx: number, dy: number, k = 0.0022) { const s = this.settings(); this.lookX += dx * k * s.sensitivity; this.lookY += dy * k * s.sensitivity * (s.invertY ? -1 : 1); }
  private wanted = false;
  /** Set by the game. False while anything on screen needs a cursor. */
  mayLock: () => boolean = () => true;
  lock() { if (!this.mayLock()) return; this.wanted = true; if (!this.touch && !this.locked) { try { const p = this.el.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => {}); } catch { /* the browser refused, look by dragging still works */ } } }
  unlock() { this.wanted = false; if (document.pointerLockElement) document.exitPointerLock(); }
  private actionFor(code: string): Action | null { const k = this.settings().keys; for (const a in k) if (k[a as Action] === code) return a as Action; return null; }
  setVirtual(a: Action, on: boolean) { if (on) { this.virtual.add(a); this.hits.add(a); this.toggles(a); this.onAction(a); } else this.virtual.delete(a); }
  isDown(a: Action): boolean {
    const s = this.settings();
    if (a === 'sprint' && s.toggleSprint) return this.sprintOn;
    if (a === 'crouch' && s.toggleCrouch) return this.crouchOn;
    const c = s.keys[a];
    return this.held.has(c) || this.virtual.has(a) || this.padHeld.has(a) || (c === 'ShiftLeft' && this.held.has('ShiftRight')) || (a === 'crouch' && this.held.has('KeyC') && c !== 'KeyC');
  }
  move(): { x: number; y: number } {
    let x = +this.isDown('right') - +this.isDown('left') + this.stick.x + this.pad.x;
    let y = +this.isDown('forward') - +this.isDown('back') + this.stick.y + this.pad.y;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }
  stopToggles() { this.sprintOn = false; }
  hit(a: Action): boolean { return this.hits.has(a); }
  /** Button presses survive until a physics step has seen them, so no jump is lost at high frame rates. */
  endFrame(stepped = true) { if (stepped) this.hits.clear(); this.lookX = this.lookY = 0; }
  private static PAD: [number, Action][] = [[0, 'jump'], [1, 'crouch'], [2, 'interact'], [3, 'manage'], [4, 'nextTool'], [5, 'build'], [7, 'use'], [8, 'map'], [9, 'pause'], [10, 'sprint'], [11, 'perspective'], [12, 'flashlight'], [13, 'inventory'], [14, 'undo'], [15, 'rotate']];
  pollPad(dt: number) {
    const p = navigator.getGamepads?.().find((g) => g && g.connected && g.mapping === 'standard');
    if (!p) { this.pad.x = this.pad.y = 0; if (this.padHeld.size) this.padHeld.clear(); return; }
    const dz = (v: number) => (Math.abs(v) < 0.16 ? 0 : v);
    this.pad.x = dz(p.axes[0]); this.pad.y = -dz(p.axes[1]);
    const lx = dz(p.axes[2]), ly = dz(p.axes[3]);
    if (lx || ly || this.pad.x || this.pad.y) this.lastDevice = 'pad';
    this.look(lx * Math.abs(lx), ly * Math.abs(ly), 2.6 * dt);
    for (const [i, a] of Input.PAD) {
      const on = p.buttons[i]?.pressed;
      if (on && !this.padHeld.has(a)) { this.padHeld.add(a); this.hits.add(a); this.lastDevice = 'pad'; this.toggles(a); this.onAction(a); } else if (!on) this.padHeld.delete(a);
    }
  }
}
