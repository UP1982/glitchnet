import { useEffect, useRef, useState } from 'react';
import { game } from '../core/Game';
import { REGION_INFO, REGION_ORDER, ARCHIVE } from '../config/archives';
import { TALKS } from '../config/dialogue';
import { CHALLENGES } from '../config/economy';
import { MACHINES, TIERS } from '../config/machines';
import { ITEMS, TOOLS, TOOL_ORDER } from '../config/tools';
import { chronologicalMemories } from '../intelligence/Memory';
import { moodOf } from '../intelligence/Personality';
import { ENDINGS } from '../story/Endings';
import { SLOTS } from '../survival/SurvivalSystem';
import { footprint } from '../tycoon/BuildingSystem';
import { Btn, Panel, clock, useRev } from './common';
import { Inspector } from './Build';
import { Manage } from './Manage';
import { PuzzleOverlay } from './Puzzles';
import { Saves } from './Saves';
import { SettingsPanel } from './SettingsPanel';
import { Wardrobe } from './Wardrobe';
import { Archives } from './Menu';
import { ui, useUI } from './store';

export function Overlays() {
  const o = useUI((s) => s.overlay), note = useUI((s) => s.note), choice = useUI((s) => s.choice), close = () => game.close();
  switch (o) {
    case 'manage': return <Manage />;
    case 'puzzle': return <PuzzleOverlay />;
    case 'pause': return <Pause />;
    case 'settings': return <Panel title="Settings" className="mid" onClose={() => ui.set({ overlay: 'pause' })}><SettingsPanel /></Panel>;
    case 'save': return <Panel title="Save and load" className="mid" onClose={() => ui.set({ overlay: 'pause' })}><Saves save={!game.net} /></Panel>;
    case 'archives': return <Panel title="Archives" className="mid" onClose={() => ui.set({ overlay: 'pause' })}><Archives /></Panel>;
    case 'wardrobe': return <Panel title="Wardrobe" className="mid" onClose={close}><Wardrobe /></Panel>;
    case 'inspect': return <Inspect />;
    case 'nexus': return <Terminal />;
    case 'inventory': return <Inventory />;
    case 'map': return <MapView />;
    case 'dead': return <div className="scrim dead"><div role="dialog" aria-label="Integrity lost"><h1>Integrity lost</h1><p>The last checkpoint still remembers you.</p><Btn kind="primary big" onClick={() => void game.respawn()}>Restore</Btn><Btn onClick={() => game.toMenu()}>Leave to menu</Btn></div></div>;
    case 'note': return note && <Panel title={note.title} sub={note.secret ? 'Hidden memory' : 'Recovered memory'} className="note" onClose={close}><p className="read">{note.text}</p><Btn kind="primary" onClick={close}>Continue</Btn></Panel>;
    case 'choice': return choice && <Panel key={choice.title + choice.text} title={choice.title} className="note" onClose={choice.closable ? close : undefined}><p className="read">{choice.text}</p><div className="opts">{choice.options.map((c) => <button type="button" key={c.text} disabled={c.disabled} onClick={() => { game.audio.play('click'); c.pick(); }}><b>{c.text}</b>{c.note && <span>{c.note}</span>}</button>)}</div></Panel>;
    case 'ending': return <Ending />;
    case 'challenge': return <ChallengeEnd />;
    default: return null;
  }
}

function Pause() {
  const net = useUI((s) => s.net), s = game.state, [quit, setQuit] = useState(false);
  return <Panel title={game.net ? 'Shared room' : 'Paused'} sub={`${s.company.name}, ${clock(s.time)} played`} className="pause" onClose={() => game.close()}>
    <nav><Btn kind="go" onClick={() => game.close()}>Resume</Btn><Btn kind="go" onClick={() => game.open('save')}>{game.net ? 'Load or export' : 'Save and load'}</Btn><Btn kind="go" onClick={() => game.open('settings')}>Settings</Btn><Btn kind="go" onClick={() => game.open('archives')}>Archives</Btn>
      {game.zone && <Btn kind="go" onClick={() => void game.respawn()}>Return to checkpoint</Btn>}<Btn kind="go" onClick={async () => { if (game.net && !quit) { setQuit(true); return; } await game.autosave(); game.toMenu(); }}>{quit ? 'Leave the room?' : game.net ? 'Leave room' : 'Save and quit to menu'}</Btn></nav>{game.net && <Room net={net} />}</Panel>;
}
function Room({ net }: { net: ReturnType<typeof ui.get>['net'] }) {
  const chat = useUI((s) => s.chat), [t, setT] = useState('');
  return <div className="room"><p>Room code <b className="code">{net.code}</b></p><ul>{net.peers.map((p) => <li key={p.id}>{p.name}{p.id === net.me ? ' (you)' : ''}, {p.role}</li>)}</ul><div className="chat" role="log">{chat.map((c, i) => <p key={i}><b>{c.who}</b> {c.text}</p>)}</div><form className="line" onSubmit={(e) => { e.preventDefault(); if (t.trim()) game.net?.chat(t); setT(''); }}><input aria-label="Message" value={t} maxLength={160} onChange={(e) => setT(e.target.value)} /><button type="submit" className="btn">Send</button></form></div>;
}
function Inspect() { useRev(); const id = useUI((s) => s.inspect), m = game.state.facility.machines.find((x) => x.id === id); return m ? <Panel title="Machine" className="note" onClose={() => game.close()}><Inspector m={m} /></Panel> : null; }

/** The terminal beside the AI Core. */
function Terminal() {
  useRev();
  const s = game.state, n = s.nexus, talk = TALKS.find((t) => t.id === n.pendingTalk), [reply, setReply] = useState<string | null>(null), log = useUI((x) => x.log), [view, setView] = useState(false), off = s.flags.nexusOff > 0;
  const mem = chronologicalMemories(s, 40);
  return <Panel title="NEXUS" sub={off ? 'Offline' : `Stage ${n.stage}, ${moodOf(s).toLowerCase()}`} className="term" onClose={() => game.close()}>
    <div className="screen" aria-live="polite">{off ? <p>NO SIGNAL</p> : view ? mem.length ? mem.map((m, i) => <p key={i}><time>{clock(m.t)}</time> {m.text}</p>) : <p>I do not have anything about you yet.</p> : reply ? <p>{reply}</p> : talk ? talk.open.map((l) => <p key={l}>{l}</p>) : <>{log.slice(-6).map((l) => <p key={l.t + l.text} className="old">{l.text}</p>)}<p>{n.stage < 2 ? 'READY.' : n.stage < 4 ? 'I am listening.' : 'You came over. You do not always.'}</p></>}</div>
    {!off && talk && !reply && !view && <div className="opts">{talk.choices.map((c, i) => <button type="button" key={c.text} onClick={() => { const r = game.command({ t: 'answer', id: talk.id, choice: i }); const said = r.message ?? c.reply; setReply(said); game.audio.voice(said, s.res.corruption / 100); }}><b>{c.text}</b></button>)}</div>}
    <div className="acts"><Btn onClick={() => { setView(!view); if (!view) game.command({ t: 'flag', k: 'viewedMemory' }); }}>{view ? 'Back' : 'What do you remember about me?'}</Btn><Btn onClick={() => { game.close(); game.openManage('nexus'); }}>Settings and permissions</Btn><Btn onClick={() => { game.close(); game.openManage('training'); }}>Train</Btn></div></Panel>;
}
function Inventory() {
  useRev(); const v = game.state.survival; if (!v) return null;
  return <Panel title="Inventory" sub={`${v.fragments} fragments, ${Math.round(v.resistance)}% resistance`} className="mid" onClose={() => game.close()}><div className="slots">{Array.from({ length: SLOTS }, (_, i) => { const x = v.inventory[i]; return x ? <button type="button" key={i} onClick={() => game.zone?.tools.item(i)}><b>{ITEMS[x.item].name}</b><span>{ITEMS[x.item].desc}</span><em>{x.n}</em></button> : <div key={i} className="empty">Empty</div>; })}</div>
    <h3>Tools</h3><ul className="tools">{TOOL_ORDER.map((t) => { const has = v.tools.includes(t); return <li key={t} className={has ? '' : 'missing'}><button type="button" disabled={!has} aria-pressed={v.tool === t} className={v.tool === t ? 'on' : ''} onClick={() => game.zone?.tools.select(t)}><b style={{ color: has ? TOOLS[t].color : undefined }}>{has ? TOOLS[t].name : 'Not found yet'}</b>{has && <span>{TOOLS[t].desc} {TOOLS[t].energy} energy.</span>}</button></li>; })}</ul>
    {v.memoriesFound.length > 0 && <><h3>Memories</h3><ul className="mems">{v.memoriesFound.map((m) => <li key={m}><button type="button" className="link" onClick={() => { const a = ARCHIVE[m]; ui.set({ note: { title: a.title, text: a.text, secret: a.secret }, overlay: 'note' }); }}>{ARCHIVE[m].title}</button></li>)}</ul></>}</Panel>;
}
function MapView() {
  const ref = useRef<HTMLCanvasElement>(null), z = game.zone, s = game.state, [go, setGo] = useState<string | null>(null);
  useEffect(() => {
    const c = ref.current!, x = c.getContext('2d')!, p = game.player, arrow = (px: number, py: number, k: number) => { x.save(); x.translate(px, py); x.rotate(-p.yaw); x.fillStyle = '#F1F5F9'; x.beginPath(); x.moveTo(0, -k); x.lineTo(k * 0.7, k * 0.8); x.lineTo(0, k * 0.4); x.lineTo(-k * 0.7, k * 0.8); x.fill(); x.restore(); };
    if (z) {
      const R = z.layout.rows, W = R[0].length, H = R.length, k = Math.max(4, Math.min(22, Math.floor(Math.min(900 / W, 560 / H)))); c.width = W * k; c.height = H * k;
      const near = (a: number, b: number) => { for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) if (z.seen.has(`${a + i},${b + j}`)) return true; return false; };
      const col: Record<string, string> = { '#': '#334155', C: '#00FFA3', R: '#0f766e', X: '#8B5CF6', G: '#8B5CF6', '~': '#7f1d2d', '*': '#8ecbe6', H: '#475569', B: '#b45309', J: '#b45309', P: '#5b3bb0', a: '#0b5a78', b: '#4a2d8c', M: '#6b7280' };
      for (let b = 0; b < H; b++) for (let a = 0; a < W; a++) { const t = R[b][a]; if (t === ' ' || !near(a, b)) continue; x.fillStyle = t === 'Q' ? col['#'] : col[t] ?? '#152033'; x.fillRect(a * k, b * k, k - 0.5, k - 0.5); }
      arrow((p.pos.x / 2) * k, (p.pos.z / 2) * k, k * 0.75);
    } else {
      const t = TIERS[s.facility.tier], k = 34; c.width = t.w * k; c.height = (t.d + 5) * k; x.fillStyle = '#111827'; x.fillRect(0, 0, t.w * k, t.d * k); x.strokeStyle = '#1f2c42'; for (let i = 0; i <= t.w; i++) { x.beginPath(); x.moveTo(i * k, 0); x.lineTo(i * k, t.d * k); x.stroke(); } for (let i = 0; i <= t.d; i++) { x.beginPath(); x.moveTo(0, i * k); x.lineTo(t.w * k, i * k); x.stroke(); }
      const C: Record<string, string> = { data: '#2dd4bf', compute: '#00D4FF', research: '#8B5CF6', power: '#FFB020', cooling: '#7dd3fc', automation: '#fb923c', ai: '#F1F5F9' };
      x.font = '600 11px system-ui'; x.textAlign = 'center';
      for (const m of s.facility.machines) { const [w, d] = footprint(m.type, m.rot), def = MACHINES[m.type]; x.fillStyle = C[def.cat]; x.globalAlpha = m.eff > 0.05 ? 0.9 : 0.35; x.fillRect(m.gx * k + 3, m.gz * k + 3, w * k - 6, d * k - 6); x.globalAlpha = 1; if (w * d >= 4) { x.fillStyle = '#080B12'; const words = def.name.split(' '); words.forEach((q, i) => x.fillText(q, (m.gx + w / 2) * k, (m.gz + d / 2) * k + (i - (words.length - 1) / 2) * 12 + 4, w * k - 8)); } }
      for (const a of s.anomalies) { x.strokeStyle = '#b794ff'; x.lineWidth = 2; x.beginPath(); x.arc((a.x / 2) * k, (a.z / 2) * k, 9, 0, 7); x.stroke(); } x.fillStyle = '#94a3b8'; x.font = '12px system-ui'; x.fillText('Lounge', t.w * k * 0.5, (t.d + 2.5) * k);
      arrow((p.pos.x / 2) * k, (p.pos.z / 2) * k, 12);
    }
  }, []);
  const v = s.survival;
  return <Panel title={z ? REGION_INFO[z.region].name : TIERS[s.facility.tier].name} sub={z ? REGION_INFO[z.region].tagline : 'The company'} className="map" onClose={() => game.close()}><canvas ref={ref} />
    {z && z.region !== 'endless' && v && <div className="travel"><h3>Regions</h3>{REGION_ORDER.map((r, i) => { const open = i === 0 || v.nodes.includes(REGION_ORDER[i - 1]), here = r === z.region; return <Btn key={r} disabled={!open || here} active={here} onClick={() => { if (go === r) void game.goRegion(r, true); else setGo(r); }}>{here ? `${REGION_INFO[r].name}, here` : open ? (go === r ? 'Travel now?' : REGION_INFO[r].name) : 'Unknown'}</Btn>; })}</div>}
    {!z && <p className="dim">Teal collects data, blue computes, violet researches, amber makes power, pale blue cools, orange is automation. Violet rings are anomalies.</p>}</Panel>;
}
function Ending() {
  const id = useUI((s) => s.ending); if (!id) return null; const e = ENDINGS[id], p = game.profile, s = game.state;
  return <div className="scrim ending"><div role="dialog" aria-label={e.name}><p>Ending {p.endings.length} of 5</p><h1>{e.name}</h1><p>{e.reward}</p><dl className="totals"><div><dt>Time</dt><dd>{clock(s.time)}</dd></div><div><dt>Memories</dt><dd>{s.survival?.memoriesFound.length ?? 0} of 20</dd></div><div><dt>Restored</dt><dd>{s.survival?.deaths ?? 0} times</dd></div><div><dt>Models trained</dt><dd>{s.training.nextId - 1}</dd></div></dl>
    <div className="acts">{id === 'replacement' ? <Btn kind="primary big" onClick={() => void game.afterEnding('loop')}>Begin the first day</Btn> : id === 'original' ? <Btn kind="primary big" onClick={() => void game.afterEnding('plus')}>Begin next iteration</Btn> : <Btn kind="primary big" onClick={() => void game.afterEnding('continue')}>{id === 'coexistence' ? 'Go back to work, together' : id === 'ascension' ? 'Start building' : 'Return to the laboratory'}</Btn>}{id !== 'original' && <Btn onClick={() => void game.afterEnding('plus')}>New Game Plus</Btn>}<Btn onClick={() => void game.afterEnding('menu')}>Main menu</Btn></div></div></div>;
}
function ChallengeEnd() {
  const won = useUI((s) => s.challenge), c = CHALLENGES.find((x) => x.id === game.state.challenge);
  return <div className="scrim ending"><div role="dialog" aria-label="Challenge over"><h1>{won ? 'Challenge won' : 'Challenge lost'}</h1><p>{c?.name}: {c?.text}</p><div className="acts"><Btn kind="primary big" onClick={() => void game.newGame({ mode: 'challenge', challenge: game.state.challenge, company: game.state.company.name })}>Try again</Btn><Btn onClick={() => game.toMenu()}>Main menu</Btn></div></div></div>;
}
