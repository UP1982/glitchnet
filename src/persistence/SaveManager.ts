import type { CampaignState, Profile } from '../core/types';
import { checksum, migrate } from './SaveMigration';

export const MANUAL_SLOTS = ['slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'slot6'];
const AUTO_KEPT = 4;
export interface SaveMeta { company: string; mode: string; phase: string; region: string | null; level: number; time: number; credits: number; corruption: number; ending: string | null; ngPlus: number; stage: number }
export interface SaveRecord { slot: string; savedAt: number; meta: SaveMeta; json: string; sum: number }

export const defaultProfile = (): Profile => ({
  version: 1, xp: 0, achievements: {}, endings: [], archives: [], completions: 0, takeoverSeen: false,
  appearance: { suit: '#DFE5EC', accent: '#00D4FF', headgear: 'visor', pack: 'toolpack', outfit: 'engineer', equipment: 'wristpad' },
  challenges: [], bestDepth: 0, lastSlot: null, lastSummary: null,
});

const metaOf = (s: CampaignState): SaveMeta => ({ company: s.company.name, mode: s.mode, phase: s.phase, region: s.survival?.region ?? null, level: s.company.level, time: s.time, credits: s.res.credits, corruption: s.res.corruption, ending: s.ending, ngPlus: s.ngPlus, stage: s.nexus.stage });
const valid = (r: SaveRecord | undefined): r is SaveRecord => !!r && typeof r.json === 'string' && checksum(r.json) === r.sum;

/** IndexedDB storage. Each write keeps the previous good copy, so an interrupted save never costs more than one step. */
export class SaveManager {
  private db: IDBDatabase | null = null;
  private memory = new Map<string, unknown>();
  /** False when the browser refuses storage, for example in some private windows. */
  persistent = false;
  private queue: Promise<unknown> = Promise.resolve();

  async open(name = 'glitchnet'): Promise<void> {
    try {
      this.db = await new Promise<IDBDatabase>((ok, no) => {
        const r = indexedDB.open(name, 1);
        r.onupgradeneeded = () => { for (const s of ['saves', 'backups', 'meta']) r.result.createObjectStore(s); };
        r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked'));
      });
      this.persistent = true;
    } catch { this.db = null; }
  }
  private get<T>(store: string, key: string): Promise<T | undefined> {
    if (!this.db) return Promise.resolve(this.memory.get(`${store}/${key}`) as T | undefined);
    return new Promise((ok, no) => { const r = this.db!.transaction(store).objectStore(store).get(key); r.onsuccess = () => ok(r.result as T); r.onerror = () => no(r.error); });
  }
  private all<T>(store: string): Promise<T[]> {
    if (!this.db) return Promise.resolve([...this.memory].filter(([k]) => k.startsWith(`${store}/`)).map(([, v]) => v as T));
    return new Promise((ok, no) => { const r = this.db!.transaction(store).objectStore(store).getAll(); r.onsuccess = () => ok(r.result as T[]); r.onerror = () => no(r.error); });
  }
  /** Runs several changes in one transaction, so either all of them happen or none do. */
  private change(ops: { store: string; key: string; value?: unknown }[]): Promise<void> {
    if (!this.db) { for (const o of ops) o.value === undefined ? this.memory.delete(`${o.store}/${o.key}`) : this.memory.set(`${o.store}/${o.key}`, structuredClone(o.value)); return Promise.resolve(); }
    return new Promise((ok, no) => {
      const t = this.db!.transaction([...new Set(ops.map((o) => o.store))], 'readwrite');
      for (const o of ops) { const st = t.objectStore(o.store); if (o.value === undefined) st.delete(o.key); else st.put(o.value, o.key); }
      t.oncomplete = () => ok(); t.onerror = () => no(t.error); t.onabort = () => no(t.error ?? new Error('aborted'));
    });
  }

  /** Saves are queued, so two quick saves can never interleave. */
  write(slot: string, s: CampaignState): Promise<void> {
    s.savedAt = Date.now();
    const json = JSON.stringify(s);
    const rec: SaveRecord = { slot, savedAt: s.savedAt, meta: metaOf(s), json, sum: checksum(json) };
    const job = this.queue.catch(() => {}).then(async () => {
      const old = await this.get<SaveRecord>('saves', slot);
      await this.change([...(valid(old) ? [{ store: 'backups', key: slot, value: old }] : []), { store: 'saves', key: slot, value: rec }]);
      if (slot.startsWith('auto:')) await this.prune();
    });
    this.queue = job;
    return job;
  }
  private async prune() {
    const autos = (await this.all<SaveRecord>('saves')).filter((r) => r.slot.startsWith('auto:')).sort((a, b) => b.savedAt - a.savedAt);
    for (const r of autos.slice(AUTO_KEPT)) await this.change([{ store: 'saves', key: r.slot }, { store: 'backups', key: r.slot }]);
  }
  /** Reads a slot, falling back to its backup when the main copy is damaged. */
  async read(slot: string): Promise<{ state: CampaignState; recovered: boolean } | null> {
    await this.queue.catch(() => {});
    const tries = [await this.get<SaveRecord>('saves', slot), await this.get<SaveRecord>('backups', slot)];
    if (!tries[0] && !tries[1]) return null;
    let why: unknown = new Error('Both copies of this save are damaged.');
    for (let i = 0; i < 2; i++) { const r = tries[i]; if (valid(r)) try { return { state: migrate(JSON.parse(r.json)), recovered: i === 1 }; } catch (e) { why = e; } }
    throw why;
  }
  async list(): Promise<SaveRecord[]> { await this.queue.catch(() => {}); return (await this.all<SaveRecord>('saves')).sort((a, b) => b.savedAt - a.savedAt); }
  remove(slot: string) { return this.change([{ store: 'saves', key: slot }, { store: 'backups', key: slot }]); }

  exportText(s: CampaignState): string { const json = JSON.stringify(s); return JSON.stringify({ game: 'GLITCHNET', sum: checksum(json), save: json }); }
  importText(text: string): CampaignState {
    let o: { game?: string; sum?: number; save?: string };
    try { o = JSON.parse(text); } catch { throw new Error('That file is not readable as a save.'); }
    if (o?.game !== 'GLITCHNET' || typeof o.save !== 'string') throw new Error('This is not a GLITCHNET save.');
    if (checksum(o.save) !== o.sum) throw new Error('This save file is damaged.');
    return migrate(JSON.parse(o.save));
  }

  async loadProfile(): Promise<Profile> {
    const p = await this.get<Partial<Profile>>('meta', 'profile').catch(() => undefined), d = defaultProfile();
    return p ? { ...d, ...p, appearance: { ...d.appearance, ...(p.appearance ?? {}) } } : d;
  }
  saveProfile(p: Profile) { return this.change([{ store: 'meta', key: 'profile', value: structuredClone(p) }]); }
  loadSettings(): Promise<unknown> { return this.get('meta', 'settings').catch(() => undefined) as Promise<unknown>; }
  saveSettings(s: unknown) { return this.change([{ store: 'meta', key: 'settings', value: structuredClone(s) }]); }
}
