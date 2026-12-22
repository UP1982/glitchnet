import { useEffect, useRef, useState } from 'react';
import { game } from '../core/Game';
import { NetClient, defaultServer } from '../multiplayer/NetClient';
import { MAX_PLAYERS, ROLES, type Role } from '../multiplayer/protocol';
import { Btn, Pick } from './common';
import { useUI } from './store';

/** Rooms are offered only after a server has really answered. */
export function Lobby() {
  const net = useUI((s) => s.net), [url, setUrl] = useState(defaultServer), [state, setState] = useState<'checking' | 'up' | 'down'>('checking'), [why, setWhy] = useState(''), [name, setName] = useState('Visitor'), [code, setCode] = useState(''), [role, setRole] = useState<Role>('engineer'), c = useRef<NetClient | null>(null);
  const check = async (u: string) => { if (c.current && c.current !== game.net) c.current.close(); setState('checking'); const n = new NetClient(game, u); c.current = n; try { await n.open(); if (c.current === n) setState('up'); } catch (e) { if (c.current === n) { setState('down'); setWhy(e instanceof Error ? e.message : 'Unavailable'); } } };
  useEffect(() => { void check(url); return () => { if (c.current && c.current !== game.net) c.current.close(); c.current = null; }; }, []);
  return <div className="lobby"><p>Up to {MAX_PLAYERS} people run one company together. The server decides everything, so nobody can place a machine you cannot afford. The story, the takeover and the regions beyond it are single-player.</p>
    <form className="line" onSubmit={(e) => { e.preventDefault(); void check(url); }}><label className="name"><span>Server address</span><input value={url} onChange={(e) => setUrl(e.target.value)} /></label><button className="btn" type="submit">Check</button></form>
    {state === 'checking' && <p className="dim">Looking for a server.</p>}
    {state === 'down' && <p className="warn">{why} Everything else in the game works without one. To start one, run <code>npm run build</code> and then <code>npm run server</code>.</p>}
    {state === 'up' && <><p className="good">Server ready.</p><label className="name"><span>Your name</span><input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} /></label>
      <div className="two"><section><h3>Open a room</h3><p className="dim">You become the Director and get a code to share.</p><Btn kind="primary" onClick={() => c.current?.create(name, `${name}'s Lab`)}>Open a room</Btn></section>
        <section><h3>Join a room</h3><label className="name"><span>Room code</span><input value={code} maxLength={5} onChange={(e) => setCode(e.target.value.toUpperCase())} /></label><Pick label="Role" v={role} options={(['engineer', 'researcher', 'operator', 'spectator'] as Role[]).map((r) => [r, ROLES[r].name] as [Role, string])} on={setRole} /><p className="dim">{ROLES[role].text}</p><Btn kind="primary" disabled={code.length < 5} onClick={() => c.current?.enter(code, name, role)}>Join</Btn></section></div>{net.error && <p className="bad">{net.error}</p>}</>}
  </div>;
}
