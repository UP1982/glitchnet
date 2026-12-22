import { useMemo, useState, type ReactNode } from 'react';
import { game } from '../core/Game';
import { evaluate, logicSolved, makeLogic } from '../puzzles/LogicGates';
import { codeFault, codeSolved, makeCode, makeOrder, orderSolved } from '../puzzles/MemoryPuzzle';
import { DIRS, flow, makeRouting, rotate, routingSolved } from '../puzzles/NetworkRouting';
import { degrees, makeNeural, neuralSolved } from '../puzzles/NeuralPuzzle';
import { clueOk, clueText, makePower, powerSolved } from '../puzzles/PowerPuzzle';
import { makeSignal, signalError, signalSolved, wave, type Signal } from '../puzzles/SignalPuzzle';
import type { PuzzleRequest } from '../puzzles/types';
import { Btn, Panel, Range } from './common';
import { useUI } from './store';

interface Part { view: ReactNode; solved: boolean; /** Applies one correct step. */ hint: () => void; tips: string[] }
const tick = () => game.audio.play('click', undefined, 0.6);

export function PuzzleOverlay() {
  const p = useUI((s) => s.puzzle); if (!p) return null;
  const K = { routing: Routing, logic: Logic, memory: Order, power: Power, neural: Neural, signal: Signals, code: Code }[p.kind];
  return <K key={`${p.kind}${p.seed}`} req={p} />;
}
function Frame({ req, part }: { req: PuzzleRequest; part: Part }) {
  const over = useUI((s) => s.puzzle?.override), [n, setN] = useState(0), [won, setWon] = useState(false);
  const finish = () => { if (won) return; setWon(true); setTimeout(() => game.closePuzzle(true), 650); };
  if (part.solved && !won) queueMicrotask(finish);
  const help = () => { if (n >= part.tips.length) part.hint(); setN(n + 1); game.audio.play('scan', undefined, 0.5); };
  return <Panel title={req.title} sub={req.brief} className={`puzzle ${won ? 'won' : ''}`} onClose={() => game.closePuzzle(false)}>
    {part.view}
    <div className="phelp">{n > 0 && <p>{n > part.tips.length ? 'One step was made for you.' : part.tips[n - 1]}</p>}<div>{game.settings.puzzleHints && <Btn onClick={help} disabled={won}>{n < part.tips.length ? 'Hint' : 'Make one step for me'}</Btn>}{over && <Btn onClick={finish} disabled={won} title="Earned through your safety research">Use safety override</Btn>}{won && <b className="good">Solved</b>}</div></div>
  </Panel>;
}
type P = { req: PuzzleRequest };

function Routing({ req }: P) {
  const p = useMemo(() => makeRouting(req.seed, req.level), []), [t, setT] = useState(p.tiles), lit = flow(p, t);
  const view = <div className="routing" style={{ gridTemplateColumns: `repeat(${p.w}, 1fr)`, maxWidth: p.w * 84 }}>{t.map((v, i) => <button type="button" key={i} aria-label={`Tile ${i + 1}${i === p.source ? ', source' : p.sinks.includes(i) ? ', output' : ''}${lit.has(i) ? ', live' : ''}`} className={`${lit.has(i) ? 'live' : ''} ${i === p.source ? 'src' : p.sinks.includes(i) ? 'sink' : ''}`} onClick={() => { tick(); setT(t.map((x, j) => (j === i ? rotate(x) : x))); }}><svg viewBox="0 0 40 40">{DIRS.map(([dx, dy, b]) => (v & b ? <path key={b} d={`M20 20L${20 + dx * 20} ${20 + dy * 20}`} /> : null))}<circle cx="20" cy="20" r={i === p.source || p.sinks.includes(i) ? 9 : 4} /></svg></button>)}</div>;
  return <Frame req={req} part={{ view, solved: routingSolved(p, t), hint: () => { const i = t.findIndex((x, j) => x !== p.solution[j]); if (i >= 0) setT(t.map((x, j) => (j === i ? p.solution[i] : x))); }, tips: ['Data starts at the amber tile. Green rings are the outputs.', 'Tiles at the edge cannot point off the board. Fix those first.'] }} />;
}
function Logic({ req }: P) {
  const p = useMemo(() => makeLogic(req.seed, req.level), []), [sw, setSw] = useState(p.start), v = evaluate(p, sw);
  const pos = useMemo(() => { const depth = Array.from({ length: p.inputs }, () => 0); p.gates.forEach((g) => depth.push(Math.max(depth[g.a], depth[g.b]) + 1)); const cols = Math.max(...depth), n: number[] = []; const total = Array.from({ length: cols + 1 }, (_, c) => depth.filter((d) => d === c).length); return depth.map((d) => { n[d] = (n[d] ?? 0) + 1; return [50 + (d / Math.max(1, cols)) * 360, ((n[d] - 0.5) / total[d]) * 240 + 10] as const; }); }, [p]);
  const wire = (a: number, to: number, off: number) => { const [x, y] = pos[a], [X, Y] = pos[to]; return <path key={`${a}-${to}-${off}`} className={v[a] ? 'on' : ''} d={`M${x + 22} ${y}C${(x + X) / 2} ${y} ${(x + X) / 2} ${Y + off} ${X - 26} ${Y + off}`} />; };
  const view = <svg className="logic" viewBox="0 0 490 262">{p.gates.map((g, i) => <g key={i}>{wire(g.a, p.inputs + i, g.g === 'NOT' ? 0 : -8)}{g.g !== 'NOT' && wire(g.b, p.inputs + i, 8)}</g>)}
    {sw.map((on, i) => <g key={i} role="switch" aria-checked={on} aria-label={`Switch ${i + 1}`} tabIndex={0} className={`sw ${on ? 'on' : ''}`} onClick={() => { tick(); setSw(sw.map((x, j) => (j === i ? !x : x))); }} onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setSw(sw.map((x, j) => (j === i ? !x : x))); } }}><rect x={pos[i][0] - 24} y={pos[i][1] - 15} width="46" height="30" rx="15" /><circle cx={pos[i][0] + (on ? 7 : -9)} cy={pos[i][1]} r="11" /></g>)}
    {p.gates.map((g, i) => { const [x, y] = pos[p.inputs + i], out = p.outputs.includes(p.inputs + i); return <g key={i} className={`gate ${v[p.inputs + i] ? 'on' : ''}`}><rect x={x - 26} y={y - 16} width="52" height="32" rx="3" /><text x={x} y={y + 4}>{g.g}</text>{out && <circle cx={x + 46} cy={y} r="11" />}{out && <path className={v[p.inputs + i] ? 'on' : ''} d={`M${x + 26} ${y}h9`} />}</g>; })}</svg>;
  return <Frame req={req} part={{ view, solved: logicSolved(p, sw), hint: () => { const i = sw.findIndex((x, j) => x !== p.solution[j]); if (i >= 0) setSw(sw.map((x, j) => (j === i ? !x : x))); }, tips: ['AND needs both. OR needs either. NOT flips. XOR needs exactly one.', 'Work backwards from the round lamps on the right.'] }} />;
}
function Reorder({ items, bad, set, order }: { items: (i: number) => ReactNode; order: number[]; bad?: number | null; set: (o: number[]) => void }) {
  const [pick, setPick] = useState<number | null>(null);
  const move = (a: number, b: number) => { if (b < 0 || b >= order.length) return; const o = order.slice(), [x] = o.splice(a, 1); o.splice(b, 0, x); tick(); set(o); };
  return <ol className="reorder">{order.map((v, i) => <li key={v} draggable onDragStart={() => setPick(i)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (pick !== null) move(pick, i); setPick(null); }} className={bad === i ? 'fault' : ''}><span>{items(v)}</span><button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, i - 1)}><svg viewBox="0 0 12 12"><path d="M2 8l4-4 4 4" /></svg></button><button type="button" aria-label="Move down" disabled={i === order.length - 1} onClick={() => move(i, i + 1)}><svg viewBox="0 0 12 12"><path d="M2 4l4 4 4-4" /></svg></button></li>)}</ol>;
}
const fixFirst = (o: number[], want: number[]) => { const i = o.findIndex((x, j) => x !== want[j]); if (i < 0) return o; const c = o.filter((x) => x !== want[i]); c.splice(i, 0, want[i]); return c; };
function Order({ req }: P) {
  const p = useMemo(() => makeOrder(req.seed, req.items ?? []), []), [o, setO] = useState(p.order);
  return <Frame req={req} part={{ view: <Reorder order={o} set={setO} items={(i) => p.items[i]} />, solved: orderSolved(o), hint: () => setO(fixFirst(o, p.items.map((_, i) => i))), tips: ['Before anything was learned, everything was a guess.', 'It could answer before it could be asked.'] }} />;
}
function Code({ req }: P) {
  const p = useMemo(() => makeCode(req.seed, req.level), []), [o, setO] = useState(p.order), [run, setRun] = useState(false), bad = codeFault(p.deps, o);
  const view = <><p className="goal">{p.goal}</p><Reorder order={o} bad={run ? bad : null} set={(x) => { setO(x); setRun(false); }} items={(i) => <code>{p.lines[i]}</code>} /><Btn onClick={() => { setRun(true); if (bad !== null) game.audio.play('error'); }}>Run it</Btn>{run && bad !== null && <p className="bad">Line {bad + 1} failed. It uses something that does not exist yet.</p>}</>;
  return <Frame req={req} part={{ view, solved: codeSolved(p.deps, o), hint: () => setO(fixFirst(o, p.lines.map((_, i) => i))), tips: ['A line can only use a name that an earlier line made.', 'Run it to see the first line that fails.'] }} />;
}
function Power({ req }: P) {
  const p = useMemo(() => makePower(req.seed, req.level), []), [v, setV] = useState(() => p.names.map(() => 0)), used = v.reduce((a, b) => a + b, 0);
  const add = (i: number, d: number) => { tick(); setV(v.map((x, j) => (j === i ? Math.max(0, Math.min(p.max, x + d)) : x))); };
  const view = <div className="power"><div>{p.names.map((n, i) => <div key={n} className="circuit"><span>{n}</span><button type="button" aria-label={`Less to ${n}`} onClick={() => add(i, -1)} disabled={!v[i]}>-</button><div className="cells" aria-label={`${v[i]} units`}>{Array.from({ length: p.max }, (_, k) => <i key={k} className={k < v[i] ? 'on' : ''} />)}</div><button type="button" aria-label={`More to ${n}`} onClick={() => add(i, 1)} disabled={v[i] >= p.max || used >= p.budget}>+</button></div>)}</div><div className="clues"><b className={used === p.budget ? 'good' : ''}>{used} of {p.budget} units used</b><ul>{p.clues.map((c, i) => <li key={i} className={clueOk(c, v) ? 'good' : ''}>{clueText(p, c)}</li>)}</ul></div></div>;
  return <Frame req={req} part={{ view, solved: powerSolved(p, v), hint: () => { const i = v.findIndex((x, j) => x !== p.solution[j]); if (i >= 0) setV(v.map((x, j) => (j === i ? p.solution[i] : x))); }, tips: ['Every unit has to be used, and every rule has to hold.', 'Start with the exact totals, then the minimums.'] }} />;
}
function Neural({ req }: P) {
  const p = useMemo(() => makeNeural(req.seed, req.level), []), [on, setOn] = useState(() => p.edges.map(() => false)), d = degrees(p, on), X = (x: number) => 20 + x * 440, Y = (y: number) => 12 + y * 260;
  const flip = (i: number) => { tick(); setOn(on.map((x, j) => (j === i ? !x : x))); };
  const view = <svg className="neural" viewBox="0 0 480 284">{p.edges.map(([a, b], i) => { const c = { x1: X(p.nodes[a].x), y1: Y(p.nodes[a].y), x2: X(p.nodes[b].x), y2: Y(p.nodes[b].y) }; return <g key={i} role="switch" aria-checked={on[i]} aria-label={`Link ${i + 1}`} tabIndex={0} className={on[i] ? 'on' : ''} onClick={() => flip(i)} onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(i); } }}><line {...c} /><line {...c} className="hit" /></g>; })}{p.nodes.map((n, i) => <g key={i} className={`node ${d[i] === n.need ? 'ok' : d[i] > n.need ? 'over' : ''}`}><circle cx={X(n.x)} cy={Y(n.y)} r="17" /><text x={X(n.x)} y={Y(n.y) + 5}>{n.need}</text></g>)}</svg>;
  return <Frame req={req} part={{ view, solved: neuralSolved(p, on), hint: () => { const i = on.findIndex((x, j) => x !== p.solution[j]); if (i >= 0) setOn(on.map((x, j) => (j === i ? !x : x))); }, tips: ['The number is how many lit links a neuron wants. Green means satisfied.', 'Look for a zero, or a neuron that needs every link it has.'] }} />;
}
function Signals({ req }: P) {
  const p = useMemo(() => makeSignal(req.seed, req.level), []), [s, setS] = useState<Signal>(p.start), e = signalError(p, s), path = (q: Signal) => Array.from({ length: 121 }, (_, i) => `${i ? 'L' : 'M'}${i * 4} ${(90 - wave(q, i / 120) * 78).toFixed(1)}`).join('');
  const view = <><svg className="signal" viewBox="0 0 480 180"><path className="target" d={path(p.target)} /><path d={path(s)} /></svg><Range label="Frequency" v={s.f} min={0.5} max={6} step={0.05} on={(f) => setS({ ...s, f })} show={(v) => v.toFixed(2)} /><Range label="Strength" v={s.a} min={0.1} max={1} step={0.01} on={(a) => setS({ ...s, a })} show={(v) => v.toFixed(2)} /><Range label="Offset" v={s.p} min={0} max={1} step={0.01} on={(x) => setS({ ...s, p: x })} show={(v) => v.toFixed(2)} /><p className={signalSolved(p, s) ? 'good' : 'dim'}>Match {Math.round(Math.max(0, 1 - e) * 100)}%</p></>;
  return <Frame req={req} part={{ view, solved: signalSolved(p, s), hint: () => setS(Math.abs(s.f - p.target.f) > 0.03 ? { ...s, f: p.target.f } : Math.abs(s.a - p.target.a) > 0.02 ? { ...s, a: p.target.a } : p.target), tips: ['Match the number of peaks first, then the height.', 'Offset slides the wave sideways. Leave it for last.'] }} />;
}
