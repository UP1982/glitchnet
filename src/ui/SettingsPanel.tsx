import { useState } from 'react';
import { game } from '../core/Game';
import { ACTION_LABEL, DEFAULT_KEYS, PRESETS, defaultSettings, keyLabel, type Action, type Settings } from '../core/Settings';
import { Btn, Pick, Range, Toggle, pct } from './common';
import { useUI } from './store';

const TABS = ['Display', 'Sound', 'Controls', 'Play', 'Access'] as const;
export function SettingsPanel() {
  useUI((s) => s.settingsRev);
  const [tab, setTab] = useState<(typeof TABS)[number]>('Display'), [wait, setWait] = useState<Action | null>(null);
  const s = game.settings, set = (p: Partial<Settings>) => game.setSettings(p), gfx = (p: Partial<Settings>) => set({ ...p, preset: 'custom' });
  const bind = (a: Action) => { setWait(a); game.input.capture = (code) => { const keys = { ...game.settings.keys }, other = (Object.keys(keys) as Action[]).find((k) => keys[k] === code); if (other && other !== a) keys[other] = keys[a]; keys[a] = code; set({ keys }); setWait(null); }; };
  return <div className="settings"><nav className="tabs" role="tablist">{TABS.map((t) => <button type="button" role="tab" key={t} aria-selected={t === tab} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</nav><div className="fields">
    {tab === 'Display' && <>
      <Pick label="Quality" v={s.preset} options={[['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra'], ['custom', 'Custom', true]]} on={(preset) => preset !== 'custom' && set({ preset, ...PRESETS[preset] })} />
      <Range label="Resolution" v={s.resolution} min={0.4} max={1} step={0.05} on={(resolution) => gfx({ resolution })} show={pct} />
      <Toggle label="Adjust resolution to hold frame rate" v={s.dynamicRes} on={(dynamicRes) => set({ dynamicRes })} />
      <Pick label="Shadows" v={s.shadows} options={[[0, 'Off'], [1, 'Low'], [2, 'Medium'], [3, 'High']]} on={(shadows) => gfx({ shadows })} />
      <Pick label="Surface detail" v={s.textures} options={[['low', 'Low'], ['high', 'High']]} on={(textures) => gfx({ textures })} />
      <Pick label="Smoothing" v={s.aa} options={[['none', 'Off'], ['smaa', 'SMAA'], ['msaa', 'MSAA']]} on={(aa) => gfx({ aa })} />
      <Toggle label="Ambient occlusion" v={s.ao} on={(ao) => gfx({ ao })} /><Toggle label="Reflections" v={s.reflections} on={(reflections) => gfx({ reflections })} /><Toggle label="Motion blur" v={s.motionBlur} on={(motionBlur) => gfx({ motionBlur })} />
      <Range label="Bloom" v={s.bloom} min={0} max={1.5} step={0.1} on={(bloom) => gfx({ bloom })} show={pct} /><Range label="Particles" v={s.particles} min={0.1} max={1.5} step={0.1} on={(particles) => gfx({ particles })} show={pct} /><Range label="View distance" v={s.viewDistance} min={50} max={200} step={10} on={(viewDistance) => gfx({ viewDistance })} show={(v) => `${v} m`} />
      <Range label="Glitch effects" v={s.glitch} min={0} max={1} step={0.1} on={(glitch) => set({ glitch })} show={pct} /><Pick label="Frame limit" v={s.fpsLimit} options={[[0, 'None'], [30, '30'], [60, '60'], [120, '120']]} on={(fpsLimit) => set({ fpsLimit })} /><Toggle label="Show frame rate" v={s.showFps} on={(showFps) => set({ showFps })} /></>}
    {tab === 'Sound' && <>{(['master', 'music', 'sfx', 'dialogue', 'ambient'] as const).map((k) => <Range key={k} label={{ master: 'Everything', music: 'Music', sfx: 'Effects', dialogue: 'Voices', ambient: 'Machines and rooms' }[k]} v={s.volume[k]} min={0} max={1} step={0.05} on={(v) => set({ volume: { ...s.volume, [k]: v } })} show={pct} />)}<Toggle label="Avoid sudden loud sounds" v={s.noLoud} on={(noLoud) => set({ noLoud })} /></>}
    {tab === 'Controls' && <>
      <Range label="Look sensitivity" v={s.sensitivity} min={0.2} max={3} step={0.1} on={(sensitivity) => set({ sensitivity })} /><Toggle label="Invert vertical look" v={s.invertY} on={(invertY) => set({ invertY })} /><Toggle label="Press once to sprint" v={s.toggleSprint} on={(toggleSprint) => set({ toggleSprint })} /><Toggle label="Press once to crouch" v={s.toggleCrouch} on={(toggleCrouch) => set({ toggleCrouch })} />
      <div className="binds">{(Object.keys(DEFAULT_KEYS) as Action[]).map((a) => <button type="button" key={a} onClick={() => bind(a)}><span>{ACTION_LABEL[a]}</span><kbd>{wait === a ? 'Press a key' : keyLabel(s.keys[a])}</kbd></button>)}</div><Btn onClick={() => set({ keys: { ...DEFAULT_KEYS } })}>Restore default keys</Btn>
      <Range label="Touch button size" v={s.touchScale} min={0.7} max={1.5} step={0.05} on={(touchScale) => set({ touchScale })} show={pct} /><Range label="Touch button opacity" v={s.touchOpacity} min={0.2} max={1} step={0.05} on={(touchOpacity) => set({ touchOpacity })} show={pct} /><Toggle label="Left-handed touch layout" v={s.touchSwap} on={(touchSwap) => set({ touchSwap })} /></>}
    {tab === 'Play' && <>
      <Pick label="Difficulty" v={s.difficulty} options={[['story', 'Story'], ['normal', 'Standard'], ['hard', 'Unforgiving']]} on={(difficulty) => set({ difficulty })} /><Toggle label="Simplified survival" note="Easier puzzles, slower enemies, softer hazards" v={s.simplified} on={(simplified) => set({ simplified })} /><Range label="Horror intensity" v={s.horror} min={0} max={1} step={0.1} on={(horror) => set({ horror })} show={pct} /><Toggle label="Puzzle hints" v={s.puzzleHints} on={(puzzleHints) => set({ puzzleHints })} /><Toggle label="Tutorial messages" v={s.tutorial} on={(tutorial) => set({ tutorial })} />
      <Range label="Field of view" v={s.fov} min={55} max={105} step={1} on={(fov) => set({ fov })} /><Toggle label="Head bob" v={s.bob} on={(bob) => set({ bob })} /><Toggle label="Camera shake" v={s.shake} on={(shake) => set({ shake })} /></>}
    {tab === 'Access' && <>
      <Toggle label="Subtitles" v={s.subtitles} on={(subtitles) => set({ subtitles })} /><Range label="Text size" v={s.textSize} min={0.85} max={1.5} step={0.05} on={(textSize) => set({ textSize })} show={pct} /><Pick label="Colour vision" v={s.colorblind} options={[['none', 'Standard'], ['protan', 'Protan'], ['deutan', 'Deutan'], ['tritan', 'Tritan']]} on={(colorblind) => set({ colorblind })} />
      <Toggle label="Reduce motion" v={s.reducedMotion} on={(reducedMotion) => set({ reducedMotion })} /><Toggle label="Reduce flashing" v={s.reducedFlashing} on={(reducedFlashing) => set({ reducedFlashing })} /><Toggle label="Reduce screen distortion" v={s.reducedDistortion} on={(reducedDistortion) => set({ reducedDistortion })} /></>}
    <Btn onClick={() => set(defaultSettings(game.input.touch))}>Restore all defaults</Btn>
  </div></div>;
}
