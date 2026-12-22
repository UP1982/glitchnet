import type { Command } from '../core/Simulation';
import type { Game } from '../core/Game';
import type { CampaignState, MachineInst } from '../core/types';
import { Avatar } from '../player/Avatar';
import { label } from '../world/World';
import { ui } from '../ui/store';
import type { PeerInfo, Pose, Role, ToClient, ToServer } from './protocol';
import type * as THREE from 'three';

export const defaultServer = () => (import.meta.env.VITE_MP_SERVER as string | undefined) ?? (location.protocol === 'https:' ? `wss://${location.host}` : `ws://${location.hostname || 'localhost'}:8787`);
interface Remote { body: Avatar; tag: THREE.Object3D; to: Pose; info: PeerInfo }

/** Connection to a co-op server. The server runs the company, and this mirrors it into the local world. */
export class NetClient {
  connected = false;
  private ws: WebSocket | null = null; private remotes = new Map<string, Remote>(); private peers: PeerInfo[] = []; private world: unknown = null; private poseT = 0; private token = ''; private code = ''; private closed = false; private tries = 0; private join: ToServer | null = null;
  constructor(private g: Game, private url: string) {}
  /** Resolves once the server has answered. Rejects when there is nothing there. */
  open(): Promise<void> {
    return new Promise((ok, no) => {
      let ws: WebSocket; try { ws = new WebSocket(this.url); } catch { no(new Error('That address is not valid.')); return; }
      this.ws = ws; const t = setTimeout(() => { ws.close(); no(new Error('No answer from that server.')); }, 5000);
      ws.onmessage = (e) => { let m: ToClient; try { m = JSON.parse(String(e.data)); } catch { return; } if (m.t === 'hello') { clearTimeout(t); ok(); } else void this.take(m); };
      ws.onerror = () => { clearTimeout(t); no(new Error('No co-op server is running at that address.')); };
      ws.onclose = () => { clearTimeout(t); if (this.ws === ws) this.lost(); };
    });
  }
  private send(m: ToServer) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  create(name: string, company: string) { this.join = { t: 'create', name, company, look: this.g.profile.appearance }; this.send(this.join); }
  enter(code: string, name: string, role: Role) { this.join = { t: 'join', code, name, role, look: this.g.profile.appearance }; this.send(this.join); }
  command(c: Command) { this.send({ t: 'cmd', c }); }
  chat(text: string) { this.send({ t: 'chat', text }); }
  tick(dt: number) { this.g.sim.state.time += dt; }
  private async take(m: ToClient) {
    const g = this.g;
    switch (m.t) {
      case 'joined': {
        const again = this.code === m.code && g.net === this; this.code = m.code; this.token = m.token; this.connected = true; this.tries = 0;
        ui.set((s) => ({ net: { ...s.net, status: 'on', code: m.code, me: m.id, error: null } }));
        if (again) this.apply(m.state); else { g.net = this; await g.enter(m.state); }
        break;
      }
      case 'state': if (g.net === this && g.sim) this.apply(m.state); break;
      case 'event': if (g.playing) g.onEvent(m.e); break;
      case 'result': if (!m.ok) { g.toast(m.message ?? 'Refused', 'warn'); g.audio.play('error'); } else if (m.message) g.toast(m.message, 'info'); break;
      case 'peers': this.peers = m.list; ui.set((s) => ({ net: { ...s.net, peers: m.list.map((p) => ({ id: p.id, name: p.online ? p.name : `${p.name} (away)`, role: p.role })) } })); break;
      case 'poses': for (const p of m.list) { const r = this.remotes.get(p.id); if (r) r.to = p; else if (p.id !== ui.get().net.me) this.spawn(p); } for (const [id, r] of this.remotes) if (!m.list.some((p) => p.id === id)) this.drop(id, r); break;
      case 'chat': ui.set((s) => ({ chat: [...s.chat, { who: m.who, text: m.text, t: Date.now() }].slice(-40) })); break;
      case 'error': ui.set((s) => ({ net: { ...s.net, error: m.message } })); if (g.net === this) { g.toast(m.message, 'bad'); g.toMenu(); } break;
    }
  }
  /** Copies the server's state in place, because the world holds references to machines. */
  private apply(n: CampaignState) {
    const s = this.g.state, old = new Map<number, MachineInst>(s.facility.machines.map((m) => [m.id, m])), tier = s.facility.tier, ids = [...old.keys()].join();
    const player = s.player; n.facility.machines = n.facility.machines.map((m) => { const o = old.get(m.id); return o ? Object.assign(o, m) : m; });
    Object.assign(s, n); s.player = player; this.g.sim.refresh();
    if (tier !== n.facility.tier) this.g.world?.onEvent({ type: 'tier' }); else if (ids !== n.facility.machines.map((m) => m.id).join()) this.g.world?.onEvent({ type: 'machines' });
    this.g.bump();
  }
  private spawn(p: Pose) {
    const info = this.peers.find((x) => x.id === p.id), w = this.g.world; if (!info || !w) return;
    const body = new Avatar(info.look), tag = label(info.name, { w: 1.2, size: 48, color: '#F1F5F9', double: true }); tag.position.y = 2.15; body.group.add(tag); body.group.position.set(p.x, p.y, p.z); w.group.add(body.group); this.remotes.set(p.id, { body, tag, to: p, info });
  }
  private drop(id: string, r: Remote) { r.body.group.removeFromParent(); r.body.dispose(); this.remotes.delete(id); }
  frame(dt: number, t: number) {
    const g = this.g, p = g.player;
    if (this.world !== g.world) { for (const [id, r] of this.remotes) this.drop(id, r); this.world = g.world; }
    this.poseT -= dt; if (this.poseT <= 0) { this.poseT = 0.1; this.send({ t: 'pose', p: { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw, v: p.speed, c: p.crouching } }); }
    const k = Math.min(1, dt * 9);
    for (const r of this.remotes.values()) { const o = r.body.group, d = Math.atan2(Math.sin(r.to.yaw - o.rotation.y), Math.cos(r.to.yaw - o.rotation.y)); o.position.x += (r.to.x - o.position.x) * k; o.position.y += (r.to.y - o.position.y) * k; o.position.z += (r.to.z - o.position.z) * k; o.rotation.y += d * k; r.body.update(dt, r.to.v, r.to.c, false, t); }
  }
  /** Tries to take the same seat back for about a minute. */
  private lost() {
    if (this.closed) return; const was = this.connected; this.connected = false;
    if (!was && !this.token) return;
    ui.set((s) => ({ net: { ...s.net, status: 'lost' } })); if (was) this.g.toast('Connection lost. Reconnecting.', 'bad');
    if (this.tries++ > 12) { this.g.toast('The server did not come back.', 'bad'); this.g.toMenu(); return; }
    setTimeout(() => { if (this.closed) return; this.open().then(() => this.send({ t: 'join', code: this.code, name: this.join && 'name' in this.join ? this.join.name : 'Visitor', role: 'engineer', look: this.g.profile.appearance, token: this.token })).catch(() => { /* onclose schedules the next try */ }); }, Math.min(6000, 800 * this.tries));
  }
  close() { this.closed = true; this.connected = false; for (const [id, r] of this.remotes) this.drop(id, r); const w = this.ws; this.ws = null; w?.close(); ui.set({ net: { status: 'off', code: '', peers: [], error: null, me: '' }, chat: [] }); }
}
