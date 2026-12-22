import { useEffect, useRef, useState } from 'react';
import { game } from '../core/Game';
import type { Action } from '../core/Settings';
import { useUI } from './store';

/** Must live outside the component: a button recreated mid-press would lose the finger and leave the action held. */
const Hold = ({ a, t, c = '' }: { a: Action; t: string; c?: string }) => <button type="button" className={c} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); game.input.setVirtual(a, true); }} onPointerUp={() => game.input.setVirtual(a, false)} onPointerCancel={() => game.input.setVirtual(a, false)}>{t}</button>;

/** On-screen controls. One thumb moves, the other looks, and every button maps to a normal action. */
export function Touch() {
  const build = useUI((s) => s.build), region = useUI((s) => s.region), prompt = useUI((s) => s.prompt !== null);
  useUI((s) => s.settingsRev);
  const look = useRef<HTMLDivElement>(null), [knob, setKnob] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const swap = game.settings.touchSwap;
  useEffect(() => {
    const el = look.current!; const ids = new Map<number, { x: number; y: number; sx: number; sy: number; move: boolean; d: number }>(); let pinch = 0;
    const down = (e: PointerEvent) => { el.setPointerCapture(e.pointerId); const left = e.clientX < innerWidth * 0.42, move = !game.build.on && (swap ? !left : left); ids.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, move, d: 0 }); game.input.lastDevice = 'touch'; if (move) setKnob({ x: e.clientX, y: e.clientY, dx: 0, dy: 0 }); };
    const mv = (e: PointerEvent) => {
      const p = ids.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.d += Math.abs(dx) + Math.abs(dy);
      if (game.build.on) { if (ids.size === 2) { const [a, b] = [...ids.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) game.build.zoom((pinch - d) * 0.05); pinch = d; } else game.build.pan(dx, dy); } else if (p.move) { const R = 52 * game.settings.touchScale, X = e.clientX - p.sx, Y = e.clientY - p.sy, l = Math.max(R, Math.hypot(X, Y)); game.input.stick.x = X / l; game.input.stick.y = -Y / l; setKnob({ x: p.sx, y: p.sy, dx: (X / l) * R, dy: (Y / l) * R }); } else game.input.look(dx, dy, 0.0052);
      p.x = e.clientX; p.y = e.clientY;
    };
    const up = (e: PointerEvent) => { const p = ids.get(e.pointerId); if (!p) return; ids.delete(e.pointerId); pinch = 0; if (p.move) { game.input.stick.x = game.input.stick.y = 0; setKnob(null); } else if (game.build.on && p.d < 10) game.build.click(0, e.clientX, e.clientY); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); game.input.stick.x = game.input.stick.y = 0; };
  }, [swap]);
  return <div className={`touch ${swap ? 'swap' : ''}`}>
    <div ref={look} className="surface" />
    {knob && <div className="stick" style={{ left: knob.x, top: knob.y }}><i style={{ transform: `translate(${knob.dx}px,${knob.dy}px)` }} /></div>}
    {!build.on && <>
      <div className="pad"><Hold a="interact" t="Use" c={`main ${prompt ? 'lit' : ''}`} /><Hold a="jump" t="Jump" c="a" /><Hold a="crouch" t="Duck" c="b" />{region ? <Hold a="use" t="Tool" c="c" /> : <Hold a="build" t="Build" c="c" />}</div>
      <div className="run"><Hold a="sprint" t="Run" /></div>
      <div className="top"><Hold a="pause" t="Pause" />{region ? <><Hold a="inventory" t="Items" /><Hold a="nextTool" t="Next" /></> : <Hold a="manage" t="Manage" />}<Hold a="flashlight" t="Light" /><Hold a="map" t="Map" /></div></>}
  </div>;
}
