import { game } from '../core/Game';
import { keyLabel } from '../core/Settings';
import { STAGES, xpForLevel } from '../config/economy';
import { RESEARCH } from '../config/research';
import { REGION_INFO } from '../config/archives';
import { TOOLS, TOOL_ORDER } from '../config/tools';
import { moodOf } from '../intelligence/Personality';
import { Bar, clock, fmt, pct, signed, useRev } from './common';
import { ui, useUI } from './store';

export function Hud() {
  useRev();
  const log = useUI((s) => s.log), speed = useUI((s) => s.speed);
  const s = game.state, r = game.sim.rates, k = game.settings.keys, act = !!game.takeover;
  if (act) return <><Objective /><Crosshair /></>;
  const net = r.income.lease + r.income.services - r.opCost, short = r.demand > r.supply, hot = s.temperature > 45, seen = s.research.done.includes('monitoring') || s.mode === 'sandbox', j = s.training.job, act2 = s.research.active;
  const lv = s.company.level, x0 = xpForLevel(lv), x1 = xpForLevel(lv + 1);
  return <div className="hud">
    <div className="tl"><strong>{s.company.name}</strong><span>Level {lv}</span><Bar v={(s.company.xp - x0) / (x1 - x0)} color="var(--violet)" label="Company experience" /><span>Reputation {fmt(s.company.reputation)}</span></div>
    <div className="tc">
      <Stat n="Credits" v={fmt(s.res.credits)} d={signed(net)} bad={net < 0} />
      <Stat n="Data" v={fmt(s.res.data)} d={`of ${fmt(r.storage)}`} bad={s.res.data >= r.storage * 0.98} />
      <Stat n="Research" v={fmt(s.res.rp)} d={signed(r.rp)} />
      <Stat n="Compute" v={fmt(r.compute)} d={`of ${fmt(r.computeMax)}`} bad={r.compute < r.computeMax * 0.7} />
    </div>
    <div className="tr">
      <Row n="Power" v={`${fmt(r.demand)} / ${fmt(r.supply)} kW`} bad={short}><Bar v={r.demand / Math.max(1, r.supply)} color={short ? 'var(--red)' : 'var(--amber)'} label="Power used" warn={short} /></Row>
      <Row n="Heat" v={`${Math.round(s.temperature)} C`} bad={hot}><Bar v={(s.temperature - 15) / 85} color={hot ? 'var(--red)' : 'var(--blue)'} label="Hall temperature" warn={hot} /></Row>
      <Row n="Intelligence" v={`${s.res.intelligence.toFixed(1)} ${STAGES[s.nexus.stage - 1].name}`}><Bar v={s.nexus.stage >= 6 ? 1 : (s.res.intelligence - STAGES[s.nexus.stage - 1].iq) / (STAGES[s.nexus.stage].iq - STAGES[s.nexus.stage - 1].iq)} color="var(--violet)" label="Progress to next stage" /></Row>
      {seen && s.mode !== 'endless' && <Row n="Corruption" v={`${s.res.corruption.toFixed(1)}%`} bad={s.res.corruption > 40}><Bar v={s.res.corruption / 100} color="var(--red)" label="Corruption" /></Row>}
    </div>
    <Objective />
    <div className="feed">
      {j && <div className="job"><span>{j.paused ? 'Training paused' : 'Training'}</span><b>{pct(j.done / j.work)}</b><Bar v={j.done / j.work} label="Training progress" /></div>}
      {act2 && <div className="job"><span>{RESEARCH[act2].name}</span><b>{pct(s.research.progress / RESEARCH[act2].cost)}</b><Bar v={s.research.progress / RESEARCH[act2].cost} color="var(--violet)" label="Research progress" /></div>}
      {!s.flags.nexusGone && log.length > 0 && <div className="log"><span>NEXUS, {moodOf(s).toLowerCase()}</span>{log.slice(-2).map((l) => <p key={l.t + l.text}>{l.text}</p>)}</div>}
    </div>
    {!game.input.touch && <div className="keys">
      {([['build', 'Build', () => game.setBuild(true)], ['manage', 'Management', () => game.openManage(ui.get().tab)], ['map', 'Map', () => game.open('map')], ['flashlight', 'Light', () => { game.flashOn = !game.flashOn; }]] as const).map(([a, t, f]) => <button type="button" key={a} onClick={f}><kbd>{keyLabel(k[a])}</kbd>{t}</button>)}
      {!game.net && <span className="speed" role="group" aria-label="Game speed">{[1, 2, 3].map((n) => <button type="button" key={n} aria-pressed={speed === n} className={speed === n ? 'on' : ''} onClick={() => ui.set({ speed: n })}>x{n}</button>)}</span>}
    </div>}
    {s.challenge && <ChallengeClock />}
    <Crosshair />
  </div>;
}
const ChallengeClock = () => { const s = game.state; return s.challenge === 'fast_profit' ? <div className="timer">{clock(1200 - s.time)} left</div> : null; };
const Stat = ({ n, v, d, bad }: { n: string; v: string; d: string; bad?: boolean }) => <div className="stat"><span>{n}</span><b>{v}</b><small className={bad ? 'bad' : ''}>{d}</small></div>;
const Row = ({ n, v, bad, children }: { n: string; v: string; bad?: boolean; children: React.ReactNode }) => <div className="row"><span>{n}</span><b className={bad ? 'bad' : ''}>{v}</b>{children}</div>;
const Crosshair = () => { const p = useUI((s) => s.prompt); return <i className={`cross ${p ? 'near' : ''}`} />; };
function Objective() { const o = useUI((s) => s.objective); if (!o) return null; return <div className="objective"><strong>{o.text}</strong>{o.hint && <p>{o.hint}</p>}{o.extra && <em>{o.extra}</em>}</div>; }

export function SurvivalHud() {
  useRev();
  const markers = useUI((s) => s.markers), threat = useUI((s) => s.threat), text = useUI((s) => s.threatText), cool = useUI((s) => s.cooldowns), live = useUI((s) => s.active);
  const v = game.state.survival; if (!v) return null;
  const t = v.tool ? TOOLS[v.tool] : null, k = game.settings.keys;
  return <div className={`hud sv ${game.player.hidden ? 'hidden' : ''}`}>
    <Objective />
    <div className="vitals">
      <Row n="Integrity" v={`${Math.ceil(v.integrity)}`} bad={v.integrity < 30}><Bar v={v.integrity / 100} color={v.integrity < 30 ? 'var(--red)' : 'var(--text-c)'} label="Integrity" warn={v.integrity < 30} /></Row>
      <Row n="Energy" v={`${Math.floor(v.energy)}`}><Bar v={v.energy / 100} color="var(--blue)" label="Energy" /></Row>
      {v.stamina < 99 && <Row n="Stamina" v=""><Bar v={v.stamina / 100} color="var(--green)" label="Stamina" /></Row>}
    </div>
    {t && <div className="tool"><div className="pips">{TOOL_ORDER.filter((x) => v.tools.includes(x)).map((x) => <button type="button" key={x} className={x === v.tool ? 'on' : ''} style={{ '--c': TOOLS[x].color } as React.CSSProperties} aria-label={TOOLS[x].name} onClick={() => game.zone?.tools.select(x)}><i style={{ transform: `scaleY(${1 - (cool[x] ?? 0) / TOOLS[x].cooldown})` }} />{TOOLS[x].key}</button>)}</div><b style={{ color: t.color }}>{t.name}</b><span>{(live[t.id] ?? 0) > 0 ? `${live[t.id].toFixed(1)} s` : (cool[t.id] ?? 0) > 0 ? `Ready in ${cool[t.id].toFixed(1)} s` : game.input.touch ? `${t.energy} energy` : `${keyLabel(k.use)} or click, ${t.energy} energy`}</span></div>}
    {text && <div className={`threat ${threat >= 1 ? 'hot' : ''}`} role="status"><span>{text}</span><Bar v={threat} color={threat >= 1 ? 'var(--red)' : 'var(--amber)'} label="Detection" /></div>}
    {markers.map((m, i) => <div key={i} className="marker" style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%`, color: m.color }}><i />{m.text}</div>)}
    {game.player.hidden && <div className="hide-note">Hidden. {keyLabel(k.interact)} to step out.</div>}
    <Crosshair />
  </div>;
}

/** Messages that can appear on any screen. */
export function Shared() {
  const toasts = useUI((s) => s.toasts), sub = useUI((s) => s.subtitle), banner = useUI((s) => s.banner), prompt = useUI((s) => s.prompt), overlay = useUI((s) => s.overlay), saving = useUI((s) => s.saving), screen = useUI((s) => s.screen);
  useUI((s) => s.settingsRev);
  const st = game.settings;
  return <>
    <div className="toasts" role="log" aria-live="polite">{toasts.map((t) => <div key={t.id} className={t.tone}>{t.text}</div>)}</div>
    {banner && !overlay && <div className="banner" key={banner.title}><h1>{banner.title}</h1><p>{banner.sub}</p></div>}
    {sub && (st.subtitles || sub.who === 'SYSTEM') && <div className={`subtitle ${sub.who === 'NEXUS' ? 'nx' : ''}`}><span>{sub.who}</span>{sub.text}</div>}
    {prompt && !overlay && screen === 'game' && <div className="prompt">{!game.input.touch && <kbd>{game.input.lastDevice === 'pad' ? 'X' : keyLabel(st.keys.interact)}</kbd>}<span>{prompt.hold ? 'Hold: ' : ''}{prompt.text}</span>{prompt.hold && <Bar v={prompt.progress} color="var(--green)" />}</div>}
    {screen === 'game' && saving !== 'idle' && <div className={`saving ${saving}`}>{saving === 'busy' ? 'Saving' : saving === 'ok' ? 'Saved' : 'Save failed'}</div>}
    {st.showFps && <Fps />}
  </>;
}
function Fps() { useRev(); return <div className="fps">{Math.round(game.rdr.fps)} fps</div>; }
export const regionName = () => { const r = ui.get().region; return r ? REGION_INFO[r].name : 'Laboratory'; };
