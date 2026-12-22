import { game } from '../core/Game';
import { keyLabel } from '../core/Settings';
import { CATEGORY_LABEL, MACHINES, MACHINE_LIST, MAX_LEVEL, TIERS, sellValue, upgradeCost } from '../config/machines';
import { RESEARCH } from '../config/research';
import type { MachineCategory, MachineInst, Priority } from '../core/types';
import { SKINS } from '../rendering/Materials';
import { hubFor, hubs, isUnlocked, linkFactor } from '../tycoon/BuildingSystem';
import { projection } from '../tycoon/Economy';
import { Bar, Btn, Pick, Toggle, fmt, pct, signed, useRev } from './common';
import { ui, useUI } from './store';

export function machineFacts(type: string): string[] {
  const d = MACHINES[type], o: string[] = [];
  if (d.compute) o.push(`${fmt(d.compute)} compute`); if (d.data) o.push(`${fmt(d.data)} data/s`); if (d.rp) o.push(`${fmt(d.rp)} research/s`);
  if (d.supply) o.push(`supplies ${fmt(d.supply)} kW`); if (d.cool) o.push(`${fmt(d.cool)} cooling`); if (d.storage) o.push(`${fmt(d.storage)} storage`);
  const b = d.bonus, n = { train: 'training speed', quality: 'model quality', rp: 'research', contract: 'contract speed', all: 'all output', repair: 'repair rate' } as const;
  for (const k of Object.keys(b) as (keyof typeof n)[]) o.push(k === 'repair' ? 'repairs machines' : `+${pct(b[k] ?? 0)} ${n[k]}`);
  if (d.power) o.push(`uses ${fmt(d.power)} kW`); if (d.heat) o.push(`${fmt(d.heat)} heat`); if (d.corruption) o.push('raises corruption');
  return o;
}

export function BuildBar() {
  useRev();
  const b = useUI((s) => s.build), sel = useUI((s) => s.inspect), touch = useUI((s) => s.touch), s = game.state, k = game.settings.keys, r = game.sim.rates;
  const m = s.facility.machines.find((x) => x.id === sel), cats = Object.keys(CATEGORY_LABEL) as MachineCategory[], next = TIERS[s.facility.tier + 1];
  const p = b.type && b.moving === null ? projection(s, b.type) : null;
  return <div className="build">
    <div className="bh"><div><strong>Construction</strong><span>{fmt(s.res.credits)} credits</span><span className={r.demand > r.supply ? 'bad' : ''}>{fmt(r.supply - r.demand)} kW spare</span><span className={r.targetTemp > 45 ? 'bad' : ''}>settling at {Math.round(r.targetTemp)} C</span></div>
      <div>{next && <Btn onClick={() => { const x = game.command({ t: 'expand' }); game.toast(x.ok ? `Expanded: ${next.name}` : x.message ?? '', x.ok ? 'good' : 'warn'); if (x.ok) { game.build.close(); game.build.open(); } }} disabled={!s.sandbox.freeBuild && s.res.credits < next.price}>Expand to {next.name}, {fmt(next.price)}</Btn>}<Btn onClick={() => { const x = game.command({ t: 'undo' }); game.toast(x.message ?? '', 'info'); }}>Undo</Btn><Btn kind="primary" onClick={() => game.setBuild(false)}>Done</Btn></div></div>
    {b.type ? <div className="placing"><div><strong>{b.moving !== null ? 'Moving' : 'Placing'} {MACHINES[b.type].name}</strong><p className={b.reason ? 'bad' : 'good'}>{b.reason ?? 'Fits here'}</p>
      {p && <p>After this: {fmt(p.power)} kW spare, {Math.round(p.temp)} C, {signed(p.net)} credits/s{p.compute > 0.5 ? `, ${signed(p.compute)} compute` : ''}</p>}
      {!touch && <p className="dim">Click to place. {keyLabel(k.rotate)} rotates. Right-click or Esc puts it away. Right-drag turns the view, wheel zooms.</p>}</div>
      <div><Btn onClick={() => game.build.rotate()}>Rotate</Btn><Btn kind="primary" disabled={!!b.reason} onClick={() => game.build.confirm()}>Place here</Btn><Btn onClick={() => game.build.pick(null)}>Put away</Btn></div></div>
      : m ? <div className="placing inspect"><Inspector m={m} inBuild /></div>
      : <><nav>{cats.map((c) => <button type="button" key={c} className={c === b.cat ? 'on' : ''} aria-pressed={c === b.cat} onClick={() => ui.set((x) => ({ build: { ...x.build, cat: c } }))}>{CATEGORY_LABEL[c]}</button>)}<span className="dim">{touch ? 'Drag to pan, pinch to zoom, tap a machine to select it.' : 'Click a machine in the hall to move, upgrade or sell it.'}</span></nav>
        <div className="shelf">{MACHINE_LIST.filter((d) => d.cat === b.cat && !d.fixed).map((d) => {
          const open = isUnlocked(s, d.id), rich = s.sandbox.freeBuild || s.res.credits >= d.price, full = s.facility.machines.filter((x) => x.type === d.id).length >= d.max;
          return <button type="button" key={d.id} className={`card ${open ? '' : 'locked'}`} disabled={!open || full || !rich} title={d.desc} onClick={() => { game.audio.play('click'); game.build.pick(d.id); }}><b>{d.name}</b><span className={rich ? 'price' : 'price bad'}>{fmt(d.price)}</span><small>{open ? (full ? 'You have the maximum' : machineFacts(d.id).join(', ')) : `Research ${RESEARCH[d.research!].name}`}</small></button>;
        })}</div></>}
  </div>;
}

export function Inspector({ m, inBuild }: { m: MachineInst; inBuild?: boolean }) {
  const s = game.state, d = MACHINES[m.type], up = m.level < MAX_LEVEL ? upgradeCost(d, m.level) : null, hub = hubFor(s, m), name = (x: MachineInst) => `${MACHINES[x.type].name} ${x.id}`;
  return <div className="inspector">
    <div className="ih"><div><strong>{d.name}</strong><p>{d.desc}</p></div></div>
    <dl><dt>Status</dt><dd className={m.failed > 0 || m.eff < 0.3 ? 'bad' : ''}>{m.failed > 0 ? `Failed, back in ${Math.ceil(m.failed)} s` : !m.enabled ? 'Switched off' : m.eff < 0.05 ? 'No power' : `${d.working} ${pct(m.eff)} output`}</dd>
      <dt>Level</dt><dd>{m.level} of {MAX_LEVEL}{m.level > 1 ? `, ${d.upgrades[m.level - 2]}` : ''}</dd><dt>Wear</dt><dd><Bar v={m.wear} color={m.wear > 0.7 ? 'var(--red)' : 'var(--amber)'} label="Wear" /></dd><dt>Failure</dt><dd>{d.failure}</dd><dt>Output</dt><dd>{machineFacts(m.type).join(', ')}</dd>
      {d.cat === 'compute' && <><dt>Network</dt><dd>{hub ? `${name(hub)}, ${pct(linkFactor(s, m))} of full speed over this cable` : 'Not connected'}</dd></>}</dl>
    <div className="ictl">
      {!d.fixed && <Toggle label="Running" v={m.enabled} on={(on) => game.command({ t: 'enable', id: m.id, on })} />}
      <Pick<Priority> label="Power priority" v={m.priority} options={[[0, 'Low'], [1, 'Normal'], [2, 'High']]} on={(p) => game.command({ t: 'priority', id: m.id, p })} />
      {m.type !== 'ai_core' && <label className="field"><span>Cable route</span><select value={m.link ?? ''} onChange={(e) => game.command({ t: 'link', id: m.id, hub: e.target.value ? +e.target.value : null })}><option value="">Automatic</option>{hubs(s).filter((h) => h.id !== m.id).map((h) => <option key={h.id} value={h.id}>{name(h)}</option>)}</select></label>}
      <Pick label="Finish" v={m.skin} options={SKINS.map((x, i) => [i, x.name, game.profile.xp < i * 150 && s.mode !== 'sandbox'] as [number, string, boolean])} on={(skin) => game.command({ t: 'skin', id: m.id, skin })} />
    </div>
    <div className="acts">
      {up !== null ? <Btn kind="primary" sound="upgrade" disabled={!s.sandbox.freeBuild && s.res.credits < up} onClick={() => { const r = game.command({ t: 'upgrade', id: m.id }); if (!r.ok) game.toast(r.message ?? '', 'warn'); }}>Upgrade: {d.upgrades[m.level - 1]}, {fmt(up)}</Btn> : <span className="dim">Fully upgraded</span>}
      {!d.fixed && <Btn onClick={() => { if (!inBuild) { game.close(); game.setBuild(true); } game.build.pick(m.type, m.id); }}>Move</Btn>}
      {!d.fixed && <Btn kind="danger" onClick={() => { game.command({ t: 'sell', id: m.id }); if (inBuild) game.build.select(null); else game.close(); }}>Sell for {fmt(sellValue(d, m.level))}</Btn>}
      {(m.failed > 0 || m.wear > 0.15) && <Btn onClick={() => game.command({ t: 'repair', id: m.id })}>Service</Btn>}
      {inBuild && <Btn onClick={() => game.build.select(null)}>Back</Btn>}
    </div></div>;
}
