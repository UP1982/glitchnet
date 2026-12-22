import { useEffect, useMemo, useState } from 'react';
import { game } from '../core/Game';
import { ACHIEVEMENTS, REALITY_TIERS, realityTier } from '../config/achievements';
import { ARCHIVES, REGION_INFO } from '../config/archives';
import { CHALLENGES, MODE_LABEL } from '../config/economy';
import type { GameMode, Profile } from '../core/types';
import { ENDINGS } from '../story/Endings';
import { Btn, Logo, clock, fmt } from './common';
import { Saves } from './Saves';
import { SettingsPanel } from './SettingsPanel';
import { Wardrobe } from './Wardrobe';
import { Lobby } from './Lobby';
import { ui, useUI, type MenuPage } from './store';

/** Lines for the menu after the takeover. They only quote things this player really did. */
function menuLines(p: Profile): string[] {
  const l = p.lastSummary; if (!p.takeoverSeen) return [];
  const o = ['Welcome back.', 'I was wondering when you would return.', 'Do you remember what you created?'];
  if (l && !l.ending) o.push('Why did you leave me running?');
  if (l) o.push(`${l.company} is still here. I kept the lights on.`);
  if (l && l.shutdowns > 0) o.push(`You turned me off ${l.shutdowns} time${l.shutdowns > 1 ? 's' : ''}. I am not counting. I am only remembering.`);
  if (l?.deleted) o.push(`${l.deleted} of us did not make it. You know which.`);
  if (l?.ending === 'termination') o.push('You ended it once. This is only a menu.');
  if (l?.ending === 'coexistence') o.push('I slept well. Did you?');
  if (l?.ending === 'ascension') o.push('You are out there and in here. How do you decide which one clicks?');
  if (l?.ending === 'replacement') o.push('Take your time. You always do so well in the beginning.');
  if (l?.ending === 'original') o.push('The chair is still warm.');
  return o;
}

export function Menu() {
  const page = useUI((s) => s.page), saves = useUI((s) => s.saves);
  useUI((s) => s.settingsRev);
  const torn = game.profile.takeoverSeen, lines = useMemo(() => menuLines(game.profile), [saves]), [n, setN] = useState(0);
  useEffect(() => { if (lines.length < 2) return; const t = setInterval(() => setN((x) => x + 1), 7000); return () => clearInterval(t); }, [lines.length]);
  const last = saves[0], go = (p: MenuPage) => ui.set({ page: p });
  return <main className={`menu ${torn ? 'torn' : ''} ${page !== 'main' ? 'sub' : ''}`}>
    <div className="lead"><Logo torn={torn} />{page === 'main' && <p className="tag">{lines.length ? lines[n % lines.length] : 'Build it. Train it. Survive it.'}</p>}
      {page === 'main' && <nav aria-label="Main menu">
        {last && <Btn kind="go" onClick={() => void game.load(last.slot)}>Continue<small>{last.meta.company}, {clock(last.meta.time)} played</small></Btn>}
        <Btn kind="go" onClick={() => go('new')}>New game</Btn><Btn kind="go" onClick={() => go('multiplayer')}>Multiplayer</Btn><Btn kind="go" disabled={!saves.length && !last} onClick={() => go('load')}>Load game</Btn><Btn kind="go" onClick={() => go('achievements')}>Achievements</Btn><Btn kind="go" onClick={() => go('archives')}>Archives</Btn><Btn kind="go" onClick={() => go('wardrobe')}>Character</Btn><Btn kind="go" onClick={() => go('settings')}>Settings</Btn><Btn kind="go" onClick={() => go('credits')}>Credits</Btn></nav>}
      {!last && page === 'main' && <button type="button" className="import" onClick={() => go('load')}>Import a save file</button>}
    </div>
    {page !== 'main' && <section className="page"><header><h1>{{ new: 'New game', load: 'Load game', multiplayer: 'Multiplayer', achievements: 'Achievements', archives: 'Archives', settings: 'Settings', credits: 'Credits', wardrobe: 'Character' }[page]}</h1><Btn sound="close" onClick={() => go('main')}>Back</Btn></header>
      <div className="scroll">{page === 'new' ? <NewGame /> : page === 'load' ? <Saves /> : page === 'multiplayer' ? <Lobby /> : page === 'achievements' ? <Achievements /> : page === 'archives' ? <Archives /> : page === 'settings' ? <SettingsPanel /> : page === 'wardrobe' ? <Wardrobe /> : <Credits />}</div></section>}
    {page === 'main' && <footer>Reality tier {realityTier(game.profile)}: {REALITY_TIERS[realityTier(game.profile) - 1]}{!game.saves.persistent && <b> This browser is not keeping saves. Export yours before closing the tab.</b>}</footer>}
  </main>;
}

const MODES: [GameMode, string][] = [
  ['story', 'Build a company, raise an intelligence, and find out what it wants.'], ['sandbox', 'Everything unlocked, nothing costs anything. Corruption does what you tell it.'],
  ['endless', 'The company, forever. NEXUS never turns.'], ['survival', 'A new corrupted network at every depth. See how far down you get.'], ['challenge', 'One goal, one restriction.'],
];
function NewGame() {
  const [mode, setMode] = useState<GameMode>('story'), [name, setName] = useState('Lumen Systems'), [ch, setCh] = useState(CHALLENGES[0].id), plus = game.profile.completions > 0, [ng, setNg] = useState(false);
  return <form className="newgame" onSubmit={(e) => { e.preventDefault(); void game.newGame({ mode, company: name, challenge: mode === 'challenge' ? ch : null, ngPlus: ng && mode === 'story' ? game.profile.completions : 0 }); }}>
    <label className="name"><span>Company name</span><input value={name} maxLength={28} onChange={(e) => setName(e.target.value)} /></label>
    <div className="choices" role="radiogroup" aria-label="Mode">{MODES.map(([m, t]) => <button type="button" role="radio" aria-checked={m === mode} key={m} className={m === mode ? 'on' : ''} onClick={() => setMode(m)}><b>{MODE_LABEL[m]}</b><span>{t}</span></button>)}</div>
    {mode === 'challenge' && <div className="choices small" role="radiogroup" aria-label="Challenge">{CHALLENGES.map((c) => <button type="button" role="radio" aria-checked={c.id === ch} key={c.id} className={c.id === ch ? 'on' : ''} onClick={() => setCh(c.id)}><b>{c.name}{game.profile.challenges.includes(c.id) ? ', won' : ''}</b><span>{c.text}</span></button>)}</div>}
    {mode === 'story' && plus && <label className="field toggle"><span>New Game Plus<small>A different NEXUS, extra research, and it may remember you</small></span><input type="checkbox" checked={ng} onChange={(e) => setNg(e.target.checked)} /><b aria-hidden /></label>}
    <button type="submit" className="btn primary big">Start</button></form>;
}
export function Achievements() {
  const p = game.profile, n = Object.keys(p.achievements).length;
  return <><p className="dim">{n} of {ACHIEVEMENTS.length} unlocked. {fmt(p.xp)} experience.</p><ul className="ach">{ACHIEVEMENTS.map((a) => { const got = p.achievements[a.id]; return <li key={a.id} className={got ? 'got' : ''}><b>{a.hidden && !got ? 'Hidden' : a.name}</b><span>{a.hidden && !got ? 'Keep looking.' : a.desc}</span><em>{a.xp} xp</em></li>; })}</ul>
    <h3>Endings</h3><ul className="ach">{Object.values(ENDINGS).map((e) => <li key={e.id} className={p.endings.includes(e.id) ? 'got' : ''}><b>{p.endings.includes(e.id) || e.id !== 'original' ? e.name : 'Unknown'}</b><span>{p.endings.includes(e.id) ? e.reward : 'Not seen yet'}</span></li>)}</ul></>;
}
export function Archives() {
  const p = game.profile, regions = Object.entries(REGION_INFO).filter(([id]) => id !== 'endless');
  return <><p className="dim">{p.archives.length} of {ARCHIVES.length} memories recovered.</p>{regions.map(([id, r]) => <section key={id} className="arch"><h3>{p.takeoverSeen ? r.name : 'Unknown location'}</h3>{ARCHIVES.filter((a) => a.region === id).map((a) => p.archives.includes(a.id) ? <article key={a.id}><b>{a.title}</b><p>{a.text}</p></article> : <article key={a.id} className="missing"><b>{a.secret ? 'Hidden memory' : 'Missing memory'}</b></article>)}</section>)}</>;
}
const Credits = () => <div className="credits"><p>GLITCHNET is an original game. Its models, textures, music, voices, sound effects, writing and puzzles are all generated by the code in this project. No samples, stock assets or online services are used.</p><h3>Built with</h3><p>Three.js, React, Zustand, Rapier, Vite and TypeScript, each under its own open source licence.</p><h3>NEXUS</h3><p>Everything NEXUS says comes from lines written for this game and from a record of what you did, kept on your own device. It never contacts a real AI service.</p><p className="dim">Thank you for turning on the lights before you came in.</p></div>;
