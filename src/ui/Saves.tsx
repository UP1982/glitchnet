import { useRef, useState } from 'react';
import { game } from '../core/Game';
import { REGION_INFO } from '../config/archives';
import { MODE_LABEL } from '../config/economy';
import type { GameMode, RegionId } from '../core/types';
import { MANUAL_SLOTS, type SaveRecord } from '../persistence/SaveManager';
import { Btn, clock, fmt } from './common';
import { useUI } from './store';

const where = (r: SaveRecord) => (r.meta.phase === 'survival' && r.meta.region ? REGION_INFO[r.meta.region as RegionId].name : r.meta.phase === 'epilogue' ? 'Afterwards' : 'Laboratory');
/** Slots, export and import. With `save` set, empty slots can be written. */
export function Saves({ save = false }: { save?: boolean }) {
  const saves = useUI((s) => s.saves), [ask, setAsk] = useState<string | null>(null), file = useRef<HTMLInputElement>(null);
  const autos = saves.filter((s) => s.slot.startsWith('auto:'));
  const download = async (slot?: string) => { const st = slot ? (await game.saves.read(slot))?.state : game.state; if (!st) return; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([game.saves.exportText(st)], { type: 'application/json' })); a.download = `glitchnet-${st.company.name.replace(/\W+/g, '-').toLowerCase()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  const row = (slot: string, r: SaveRecord | undefined, name: string) => <li key={slot}><div><b>{r ? r.meta.company : 'Empty'}</b><span>{name}{r && `, ${MODE_LABEL[r.meta.mode as GameMode]}, ${where(r)}, level ${r.meta.level}, ${fmt(r.meta.credits)} credits, ${clock(r.meta.time)} played, saved ${new Date(r.savedAt).toLocaleString()}`}</span></div>
    <div>{save && !slot.startsWith('auto:') && <Btn kind="primary" onClick={() => (r && ask !== `w${slot}` ? setAsk(`w${slot}`) : (setAsk(null), void game.save(slot)))}>{ask === `w${slot}` ? 'Replace this save?' : 'Save here'}</Btn>}{r && <><Btn onClick={() => void game.load(slot)}>Load</Btn><Btn onClick={() => void download(slot)}>Export</Btn><Btn kind="danger" onClick={() => { if (ask !== slot) { setAsk(slot); return; } setAsk(null); void game.saves.remove(slot).then(() => game.refreshSaves()); }}>{ask === slot ? 'Really delete?' : 'Delete'}</Btn></>}</div></li>;
  return <div className="saves"><ul>{MANUAL_SLOTS.map((s, i) => row(s, saves.find((r) => r.slot === s), `Slot ${i + 1}`))}</ul>{autos.length > 0 && <><h3>Automatic saves</h3><ul>{autos.map((r) => row(r.slot, r, 'Autosave'))}</ul></>}
    <div className="acts">{save && <Btn onClick={() => void download()}>Export current game</Btn>}<Btn onClick={() => file.current?.click()}>Import a save file</Btn><input ref={file} type="file" accept=".json,application/json" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { await game.enter(game.saves.importText(await f.text())); } catch (x) { game.toast(x instanceof Error ? x.message : 'That file could not be read.', 'bad'); } }} /></div></div>;
}
