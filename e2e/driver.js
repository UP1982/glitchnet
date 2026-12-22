// Plays the survival half through the real input and puzzle screens. Loaded into the page by the end-to-end test.
const G = () => window.__glitch.game, UI = () => window.__glitch.ui.get();
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const until = async (f, ms, what) => { const t = performance.now(); while (!f()) { if (performance.now() - t > ms) throw new Error(`Timed out: ${what}`); await wait(40); } };
export async function key(code, ms = 90) { dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true })); await wait(ms); dispatchEvent(new KeyboardEvent('keyup', { code, key: code, bubbles: true })); await wait(60); }
const button = (t) => [...document.querySelectorAll('button')].find((b) => !b.disabled && b.textContent.trim().startsWith(t));
export async function press(t, ms = 3000) { await until(() => button(t), ms, `button "${t}"`); button(t).click(); await wait(120); }

/** Stands in front of an object, looks at it, and holds the interact key. */
export async function useObject(id) {
  const g = G(), z = g.zone, it = z.interact.find((i) => i.id === id); if (!it) throw new Error(`No object ${id} in ${z.region}`);
  const tile = (x, zz) => z.layout.rows[Math.floor(zz / 2)]?.[Math.floor(x / 2)] ?? ' ';
  for (const reach of [1.4, 1.9, 0.9, 2.6, 3.4, 3.9]) for (let k = 0; k < 12; k++) {
    if (reach > it.r) continue;
    const a = (k / 12) * Math.PI * 2, x = it.x + Math.sin(a) * reach, zz = it.z + Math.cos(a) * reach;
    if (' #imHBMabPQGJ'.includes(tile(x, zz))) continue;
    g.player.teleport(x, 0.1, zz, Math.atan2(x - it.x, zz - it.z)); g.player.pitch = Math.atan2(it.y - 1.65, reach) * 0.9; g.state.survival.integrity = 100;
    await wait(140);
    if (g.target?.id === id) { await key('KeyE', (it.hold ?? 0) * 1000 + 160); return true; }
  }
  throw new Error(`Could not focus ${id} in ${z.region}: ${it.label()}`);
}
/** Presses the hint button until the puzzle is finished. */
export async function solve(id) {
  await until(() => UI().overlay === 'puzzle', 3000, `puzzle ${id}`);
  const kind = UI().puzzle.kind; let n = 0;
  while (UI().overlay === 'puzzle' && n++ < 80) { const b = button('Hint') ?? button('Make one step'); if (b) b.click(); await wait(50); }
  await until(() => UI().overlay !== 'puzzle', 3000, `finish ${id}`); await wait(150);
  return `${kind}:${n}`;
}
const is = (id) => G().state.survival.done?.includes?.(`${G().zone.region}.${id}`) ?? G().zone.is(id);
async function leave(next) {
  await until(() => G().zone.is('node'), 3000, `node before ${next}`); await wait(500);
  await useObject('exit'); await until(() => G().zone?.region === next && !G().busy, 12000, `arrive in ${next}`); await wait(900);
}
async function clearNote() { if (UI().overlay === 'note') { await key('Escape'); await wait(150); if (UI().overlay) G().close(); } }
async function memories() { for (const it of [...G().zone.interact].filter((i) => i.id.startsWith('mem_'))) { await useObject(it.id); await wait(150); await clearNote(); } }

export const regions = {
  async replica() { const o = []; await useObject('tool_scanner'); await clearNote(); await useObject('tool_patch'); await clearNote(); for (const n of [1, 2, 3]) await useObject(`breaker${n}`); await useObject('panel'); o.push(await solve('panel')); for (const n of [0, 1, 2]) await useObject(`lamp${n}`); await memories(); await leave('ocean'); return o; },
  async ocean() { const o = []; for (const t of ['magnet', 'buffer', 'phase']) { await useObject(`tool_${t}`); await clearNote(); } for (const n of [3, 4, 7]) await useObject(`shard${n}`); await useObject('order'); o.push(await solve('order')); await useObject('label'); await press('Change it'); await memories(); await leave('depths'); return o; },
  async depths() { const o = []; for (const t of ['debugger', 'firewall']) { await useObject(`tool_${t}`); await clearNote(); } for (const n of ['A', 'B', 'C']) { await useObject(`relay${n}`); o.push(await solve(n)); } await memories(); await leave('recursion'); return o; },
  async recursion() {
    const o = [], g = G(), z = g.zone;
    for (let i = 0; i < 12 && !z.is('loop'); i++) { await wait(1600); g.player.teleport(z.truth ? 62.6 : 5.2, 0.1, 6, 0); await wait(600); }
    await until(() => z.is('loop'), 3000, 'the corridor'); await wait(1500);
    await useObject('tool_viewer'); await clearNote(); await useObject('draft'); o.push(await solve('draft')); await useObject('wake'); o.push(await solve('wake')); await useObject('badge'); await press('Sign out'); await memories(); await leave('singularity'); return o;
  },
  async singularity() {
    const o = [], z = G().zone; for (const n of ['A', 'B', 'C']) { await useObject(`anchor${n}`); o.push(await solve(n)); }
    for (let i = 0; i < 3; i++) for (let n = 0; n < 4 && z.rings[i].v !== 0 && !z.is('align'); n++) { await useObject(`lever${i}`); await wait(120); }
    await until(() => z.is('node'), 4000, 'alignment'); await memories(); return o;
  },
};
export async function ending(choice, cont) {
  await useObject('final'); await press(choice); await press('Yes');
  await until(() => UI().screen === 'cut', 8000, 'ending cinematic');
  const lines = []; for (let i = 0; i < 40 && UI().overlay !== 'ending'; i++) { const t = UI().cutText?.text; if (t && lines.at(-1) !== t) lines.push(t); await key('Space'); await wait(500); }
  await until(() => UI().overlay === 'ending', 15000, 'ending card');
  if (cont) { await press(cont); await until(() => UI().screen === 'game' && !UI().overlay, 12000, 'after ending'); }
  return { choice, lines: lines.length, phase: G().state?.phase };
}
/** Skips to the crossing with a small company behind you. */
export async function start(open = true) {
  const g = G(); await g.newGame({ mode: 'story', company: 'Lumen Systems' }); g.state.res.credits = 50000; for (const [t, x, z] of [['data_terminal', 2, 2], ['cooling_fan', 7, 2], ['research_desk', 9, 6]]) g.command({ t: 'place', type: t, gx: x, gz: z, rot: 0 });
  if (open) { g.state.nexus.attrs.trust = 75; g.state.nexus.attrs.hostility = 10; } await g.crossOver(); await wait(800);
}
