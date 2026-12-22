import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { game } from '../core/Game';
import type { Appearance } from '../core/types';
import { ACCENTS, Avatar, SUITS } from '../player/Avatar';
import { Pick } from './common';
import { useUI } from './store';

const Swatch = ({ label, list, v, on }: { label: string; list: string[]; v: string; on: (c: string) => void }) => <div className="field pick"><span>{label}</span><div className="sw">{list.map((c, i) => <button type="button" key={c} aria-label={`${label} ${i + 1}`} aria-pressed={c === v} className={c === v ? 'on' : ''} style={{ background: c }} onClick={() => on(c)} />)}</div></div>;
/** Character options with a live preview drawn by a small second renderer. */
export function Wardrobe() {
  useUI((s) => s.rev);
  const ref = useRef<HTMLCanvasElement>(null), a = game.profile.appearance, key = JSON.stringify(a), fig = useRef<{ scene: THREE.Scene; body: Avatar } | null>(null);
  useEffect(() => {
    const el = ref.current!, r = new THREE.WebGLRenderer({ canvas: el, antialias: true, alpha: true }), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 0.62, 0.1, 20);
    r.setPixelRatio(Math.min(2, devicePixelRatio)); r.setSize(300, 484, false); cam.position.set(0, 1.25, -4.4); cam.lookAt(0, 0.95, 0);
    scene.add(new THREE.HemisphereLight(0xcfe2ff, 0x202838, 1.6)); const k = new THREE.DirectionalLight(0xffffff, 2.6); k.position.set(-2, 3, -3); const b = new THREE.DirectionalLight(0x8b5cf6, 2); b.position.set(3, 2, 2); scene.add(k, b);
    fig.current = { scene, body: new Avatar(game.profile.appearance) }; scene.add(fig.current.body.group);
    let id = 0, last = performance.now(); const loop = (now: number) => { id = requestAnimationFrame(loop); const f = fig.current; if (!f) return; f.body.group.rotation.y = Math.sin(now * 0.0005) * 0.7; f.body.update((now - last) / 1000, 0, false, false, now / 1000); last = now; r.render(scene, cam); }; id = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(id); fig.current?.body.dispose(); fig.current = null; r.dispose(); r.forceContextLoss(); };
  }, []);
  useEffect(() => { const f = fig.current; if (!f) return; f.body.group.removeFromParent(); f.body.dispose(); f.body = new Avatar(game.profile.appearance); f.scene.add(f.body.group); }, [key]);
  const set = (p: Partial<Appearance>) => game.setAppearance(p);
  return <div className="wardrobe"><canvas ref={ref} aria-label="Your character" /><div className="fields">
    <Pick label="Outfit" v={a.outfit} options={[['engineer', 'Engineer'], ['researcher', 'Researcher'], ['operator', 'Operator']]} on={(outfit) => set({ outfit })} /><Swatch label="Suit colour" list={SUITS} v={a.suit} on={(suit) => set({ suit })} /><Swatch label="Light colour" list={ACCENTS} v={a.accent} on={(accent) => set({ accent })} />
    <Pick label="Head" v={a.headgear} options={[['visor', 'Visor'], ['helmet', 'Helmet'], ['cap', 'Cap'], ['hood', 'Hood'], ['none', 'None']]} on={(headgear) => set({ headgear })} /><Pick label="Back" v={a.pack} options={[['toolpack', 'Tool pack'], ['tank', 'Tank'], ['antenna', 'Antenna'], ['none', 'None']]} on={(pack) => set({ pack })} /><Pick label="Equipment" v={a.equipment} options={[['wristpad', 'Wrist pad'], ['shoulderlight', 'Shoulder light'], ['toolbelt', 'Tool belt'], ['none', 'None']]} on={(equipment) => set({ equipment })} />
    <p className="dim">You can also change this at the wardrobe in the lounge. Press V to see yourself.</p></div></div>;
}
