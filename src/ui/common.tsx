import { useEffect, useRef, type ReactNode } from 'react';
import { game } from '../core/Game';
import type { Sfx } from '../audio/AudioManager';
import { useUI } from './store';

export const useRev = () => useUI((s) => s.rev);
export function fmt(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (a >= 1e4) return `${(n / 1e3).toFixed(1)}K`;
  if (a >= 100 || Number.isInteger(n)) return Math.round(n).toLocaleString('en-US');
  return n.toFixed(1);
}
export const signed = (n: number) => `${n >= 0 ? '+' : '-'}${fmt(Math.abs(n))}`;
export const pct = (n: number) => `${Math.round(n * 100)}%`;
export function clock(t: number): string { const s = Math.max(0, Math.round(t)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`; }
const blip = (s: Sfx) => game.audio?.play(s, undefined, 0.6);

export function Btn({ children, onClick, disabled, kind = '', title, active, sound = 'click' }: { children: ReactNode; onClick: () => void; disabled?: boolean; kind?: string; title?: string; active?: boolean; sound?: Sfx }) {
  return <button type="button" className={`btn ${kind} ${active ? 'on' : ''}`} disabled={disabled} title={title} aria-pressed={active} onMouseEnter={() => !disabled && blip('hover')} onClick={() => { blip(sound); onClick(); }}>{children}</button>;
}
export function Bar({ v, color = 'var(--blue)', label, warn }: { v: number; color?: string; label?: string; warn?: boolean }) {
  const p = Math.max(0, Math.min(1, v));
  return <div className={`bar ${warn ? 'warn' : ''}`} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)}><i style={{ transform: `scaleX(${p})`, background: color }} /></div>;
}
export function Range({ label, v, min, max, step, on, show }: { label: string; v: number; min: number; max: number; step: number; on: (v: number) => void; show?: (v: number) => string }) {
  return <label className="field"><span>{label}</span><input type="range" min={min} max={max} step={step} value={v} onChange={(e) => on(+e.target.value)} /><output>{show ? show(v) : v}</output></label>;
}
export function Toggle({ label, v, on, note }: { label: string; v: boolean; on: (v: boolean) => void; note?: string }) {
  return <label className="field toggle"><span>{label}{note && <small>{note}</small>}</span><input type="checkbox" checked={v} onChange={(e) => { blip('click'); on(e.target.checked); }} /><b aria-hidden /></label>;
}
export function Pick<T extends string | number>({ label, v, options, on }: { label: string; v: T; options: [T, string, boolean?][]; on: (v: T) => void }) {
  return <div className="field pick"><span>{label}</span><div className="seg" role="group" aria-label={label}>{options.map(([k, t, off]) => <button type="button" key={String(k)} disabled={off} aria-pressed={k === v} className={k === v ? 'on' : ''} onClick={() => { blip('click'); on(k); }}>{t}</button>)}</div></div>;
}

export interface Series { name: string; color: string; pts: [number, number][]; dash?: boolean }
/** Small line chart with a labelled zero, used for training and history. */
export function Chart({ series, h = 120, max, min = 0, xmax = 1, unit = (v) => fmt(v), title }: { series: Series[]; h?: number; max?: number; min?: number; xmax?: number; unit?: (v: number) => string; title: string }) {
  const W = 420, top = max ?? Math.max(1e-6, ...series.flatMap((s) => s.pts.map((p) => p[1]))) * 1.1, L = 44, X = (x: number) => L + (x / (xmax || 1)) * (W - L - 6), Y = (y: number) => 8 + (1 - (Math.min(Math.max(y, min), top) - min) / (top - min || 1)) * (h - 26);
  return <figure className="chart"><figcaption>{title}<span>{series.map((s) => <em key={s.name}><i style={{ background: s.color }} />{s.name} <b>{s.pts.length ? unit(s.pts[s.pts.length - 1][1]) : 'none yet'}</b></em>)}</span></figcaption>
    <svg viewBox={`0 0 ${W} ${h}`} role="img" aria-label={title}>
      {[0, 0.5, 1].map((k) => { const v = min + (top - min) * k; return <g key={k}><line x1={L} x2={W - 6} y1={Y(v)} y2={Y(v)} /><text x={L - 6} y={Y(v) + 3}>{unit(v)}</text></g>; })}
      {series.map((s) => <path key={s.name} d={s.pts.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('')} stroke={s.color} strokeDasharray={s.dash ? '5 4' : undefined} />)}
      {series.map((s) => { const p = s.pts[s.pts.length - 1]; return p && <circle key={s.name} cx={X(p[0])} cy={Y(p[1])} r="3" fill={s.color} />; })}
    </svg></figure>;
}

/** Dialog frame. Focus moves inside, and comes back when it closes. */
export function Panel({ title, sub, children, onClose, className = '', actions }: { title: string; sub?: ReactNode; children: ReactNode; onClose?: () => void; className?: string; actions?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const old = document.activeElement as HTMLElement | null; ref.current?.focus(); return () => old?.focus?.(); }, []);
  const trap = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab') return;
    const f = [...ref.current!.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select,textarea,[tabindex="0"]')]; if (!f.length) return;
    const a = document.activeElement; if (e.shiftKey && (a === f[0] || a === ref.current)) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  };
  return <div className="scrim"><div ref={ref} className={`panel ${className}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={trap}>
    <header><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>{actions}{onClose && <button type="button" className="x" aria-label="Close" onClick={onClose}><svg viewBox="0 0 16 16"><path d="M3 3l10 10M13 3L3 13" /></svg></button>}</header>
    <div className="body">{children}</div></div></div>;
}

/** Hand-drawn wordmark: squared letters with one slice displaced. */
export function Logo({ torn = false }: { torn?: boolean }) {
  const G: Record<string, string> = {
    G: 'M30 8V0H0V44H30V20H16V28H21V36H9V8Z', L: 'M0 0V44H28V35H9V0Z', I: 'M0 0V44H9V0Z', T: 'M0 0V9H11V44H20V9H31V0Z', C: 'M29 9V0H0V44H29V35H9V9Z',
    H: 'M0 0V44H9V26H21V44H30V0H21V17H9V0Z', N: 'M0 0V44H9V16L21 44H30V0H21V27L10 0Z', E: 'M0 0V44H28V35H9V26H24V18H9V9H28V0Z',
  };
  const W: Record<string, number> = { G: 36, L: 32, I: 15, T: 36, C: 34, H: 37, N: 37, E: 33 };
  let x = 0; const word = [...'GLITCHNET'].map((c, i) => { const g = <path key={i} d={G[c]} transform={`translate(${x} 0)`} fillRule="evenodd" />; x += W[c]; return g; });
  return <svg className={`logo ${torn ? 'torn' : ''}`} viewBox={`-10 -2 ${x + 14} 48`} role="img" aria-label="GLITCHNET">
    <defs><clipPath id="lgA"><path d="M-20 -4H400V15H-20ZM-20 23H400V50H-20Z" /></clipPath><clipPath id="lgB"><path d="M-20 15H400V23H-20Z" /></clipPath></defs>
    <g clipPath="url(#lgA)">{word}</g><g clipPath="url(#lgB)"><g className="slice">{word}</g></g></svg>;
}
