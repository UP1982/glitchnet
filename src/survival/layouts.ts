import { TIERS } from '../config/machines';
import { makeRng, shuffle, type Imprint, type MachineInst, type RegionId } from '../core/types';
import { footprint } from '../tycoon/BuildingSystem';

/**
 * Level plans as character grids, one character per 2 metre tile. Pure data, so tests can prove every goal is reachable.
 *   # wall   . floor   (space) void   ~ pulsing current   * ice   ^ steam vent   t crawl tunnel   i pillar
 *   P phase wall   Q false wall (the scanner shows it)   B broken bridge   J jammed door (patch)   G sealed gate
 *   a b phase platforms   M moving platform lane   H locker   C checkpoint   R recharge   S start   X exit
 *   k repair kit   e energy cell   d decoy   z stabilizer   f fragments   digits and other letters: region objects
 */
export interface Layout {
  rows: string[];
  /** Named points in tile coordinates. */
  at: Record<string, [number, number]>;
  /** Machines from the player's facility, shifted into this map. */
  machines?: MachineInst[];
}

export class Plan {
  g: string[][];
  at: Layout['at'] = {};
  constructor(public w: number, public h: number, fill = '#') { this.g = Array.from({ length: h }, () => new Array<string>(w).fill(fill)); }
  fill(x: number, z: number, w: number, h: number, c = '.') { for (let j = z; j < z + h; j++) for (let i = x; i < x + w; i++) this.put(i, j, c); return this; }
  put(x: number, z: number, c: string) { if (z >= 0 && z < this.h && x >= 0 && x < this.w) this.g[z][x] = c; return this; }
  get(x: number, z: number) { return this.g[z]?.[x] ?? ' '; }
  name(k: string, x: number, z: number) { this.at[k] = [x, z]; return this; }
  done(): Layout { return { rows: this.g.map((r) => r.join('')), at: this.at }; }
}

export const SOLID = new Set(['#', 'i', 'm']);
/** Tiles a player can stand on once every tool and switch is available. */
export const passable = (c: string) => c !== ' ' && !SOLID.has(c);

/** Every tile reachable from the start with all tools. Set `strict` to forbid phase and false walls. */
export function reachable(l: Layout, from: [number, number], strict = false): Set<string> {
  const seen = new Set([from.join()]), q = [from];
  while (q.length) {
    const [x, z] = q.pop()!;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz, k = `${nx},${nz}`, c = l.rows[nz]?.[nx] ?? ' ';
      if (seen.has(k) || !passable(c) || (strict && (c === 'P' || c === 'Q'))) continue;
      seen.add(k); q.push([nx, nz]);
    }
  }
  return seen;
}

export function replicaLayout(im: Imprint): Layout {
  const T = TIERS[im.tier], W = T.w, D = T.d, hx = 6, hz = 11;
  const p = new Plan(hx + W + 9, hz + D + 7);
  p.fill(hx, hz, W, D);
  // The lounge, where you wake up.
  p.fill(hx + 1, hz + D + 1, 8, 4).fill(hx + 4, hz + D, 2, 1); p.put(hx + 4, hz + D + 3, 'S').put(hx + 7, hz + D + 2, '4').put(hx + 1, hz + D + 4, 'l');
  // Service room with the first breaker.
  p.fill(1, hz + 1, 4, 6).put(5, hz + 4, '.').put(1, hz + 4, '1').put(3, hz + 1, 'H').put(1, hz + 6, 'k').put(4, hz + 6, 'l');
  // The corridor behind a wall that used to be a window.
  p.fill(2, 5, hx + W + 4, 3).fill(hx + 2, 8, 1, 3).fill(hx + W - 3, 8, 1, 3); p.put(hx + W + 5, 6, '2').put(2, 6, '5').put(hx + 6, 5, 'H').put(hx + W - 1, 7, 'H').put(hx + 4, 7, 'f').put(hx + W + 1, 5, 'e').put(4, 5, 'C');
  p.fill(2, 2, 5, 2).put(4, 4, 'Q').name('secret', 3, 2).name('mem1', hx + W + 2, 7);
  // Storage behind a jammed door.
  const ex = hx + W;
  p.put(ex, hz + 2, 'J').fill(ex + 1, hz + 1, 6, 4).put(ex + 6, hz + 2, '3').put(ex + 3, hz + 4, 'l').put(ex + 5, hz + 4, 'R').name('mem2', ex + 2, hz + 1);
  // The way out.
  p.put(ex, hz + D - 3, 'G').fill(ex + 1, hz + D - 4, 6, 3).put(ex + 5, hz + D - 3, 'X');
  p.name('hall', hx, hz).name('mem3', hx + 8, hz + D + 1);
  // Keep the player's machines, but never where they would seal the hall.
  const keep: MachineInst[] = [];
  const goals: [number, number][] = [[1, hz + 4], [hx + W + 5, 6], [2, 6], [ex + 6, hz + 2], [ex + 5, hz + D - 3], [hx + 2, 8], [hx + W - 3, 8]];
  const S: [number, number] = [hx + 4, hz + D + 3];
  const core = im.machines.find((m) => m.type === 'ai_core');
  for (const m of [...(core ? [core] : []), ...im.machines.filter((x) => x !== core)]) {
    const [w, d] = footprint(m.type, m.rot), x0 = hx + m.gx, z0 = hz + m.gz;
    const door = (x: number, z: number) => (x === hx && Math.abs(z - hz - 4) < 2) || (x === ex - 1 && (Math.abs(z - hz - 2) < 2 || Math.abs(z - hz - D + 3) < 2)) || (z === hz && (Math.abs(x - hx - 2) < 2 || Math.abs(x - hx - W + 3) < 2)) || z === hz + D - 1;
    let ok = true;
    const cells: [number, number][] = [];
    for (let x = x0; x < x0 + w; x++) for (let z = z0; z < z0 + d; z++) { if (p.get(x, z) !== '.' || (door(x, z) && m !== core)) ok = false; cells.push([x, z]); }
    if (!ok) continue;
    cells.forEach(([x, z]) => p.put(x, z, 'm'));
    const r = reachable(p.done(), S);
    const around = m !== core || [[-1, 0], [w, 0], [0, -1], [0, d]].some(([a, b]) => r.has(`${x0 + a},${z0 + b}`));
    if (around && goals.every((g) => r.has(g.join()))) keep.push({ ...m, gx: x0, gz: z0 }); else cells.forEach(([x, z]) => p.put(x, z, '.'));
  }
  const c = keep.find((m) => m.type === 'ai_core') ?? { gx: hx + 5, gz: hz + 4 };
  p.name('core', c.gx, c.gz);
  const l = p.done();
  l.machines = keep;
  return l;
}

const OCEAN = [
  '                                                  ',
  '                              .........           ',
  '   .....                      .f.....k.           ',
  '   .3.f.                      ...i.i...      .... ',
  '   .....                      ....O....      .CR. ',
  '     B                        ....C....aa1bb..XG. ',
  '     B                        ...i.i...      .... ',
  '     B                        .........           ',
  '   .....                          M               ',
  '   .V.d.aaa.....                  M               ',
  '   ..1..   ..e..                  M               ',
  '   .....   ..5..                  M               ',
  '     b     .....                  M               ',
  '     b       ~                    M               ',
  '     b       ~                    M               ',
  '   .....     ~                  .....             ',
  '   ..1..   .....                ..1..             ',
  '   .S...aaa..C..bb1aa............6.R.~~~~.....    ',
  '   .....   ..1..                ..C..    ..4f.    ',
  '           ..h..                .....    ...7.    ',
  '             .                           .....    ',
  '             .                             P      ',
  '            ...                            P      ',
  '            .8.                           ...     ',
  '            .z.                           .n.     ',
  '                                          .f.     ',
  '                                                  ',
];
export function oceanLayout(): Layout { const w = Math.max(...OCEAN.map((r) => r.length)); return { rows: OCEAN.map((r) => r.padEnd(w).replace('h', 'f')), at: { secret: [43, 24] } }; }

/** A braided maze that grows with the player's compute hall. */
export function depthsLayout(im: Imprint, seed: number): Layout {
  const rnd = makeRng(seed ^ 0x51ed);
  const n = Math.min(13, 8 + Math.floor(im.compute / 5)), m = Math.min(10, 7 + Math.floor(im.compute / 8));
  const ox = 2, oz = 8, p = new Plan(ox + n * 2 + 8, oz + m * 2 + 3);
  const X = (c: number) => ox + 1 + c * 2, Z = (c: number) => oz + 1 + c * 2;
  const seen = new Set(['0,0']), stack: [number, number][] = [[0, 0]];
  p.put(X(0), Z(0), '.');
  while (stack.length) {
    const [x, z] = stack[stack.length - 1];
    const o = shuffle([[1, 0], [-1, 0], [0, 1], [0, -1]], rnd).filter(([a, b]) => x + a >= 0 && z + b >= 0 && x + a < n && z + b < m && !seen.has(`${x + a},${z + b}`));
    if (!o.length) { stack.pop(); continue; }
    const [a, b] = o[0]; p.put(X(x) + a, Z(z) + b, '.').put(X(x + a), Z(z + b), '.'); seen.add(`${x + a},${z + b}`); stack.push([x + a, z + b]);
  }
  const exits = (x: number, z: number) => [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => p.get(X(x) + a, Z(z) + b) !== '#').length;
  // Open most dead ends so there is always a second way out. Some of those openings are crawl tunnels.
  for (let x = 0; x < n; x++) for (let z = 0; z < m; z++) if (exits(x, z) === 1 && rnd() < 0.85) {
    const o = shuffle([[1, 0], [-1, 0], [0, 1], [0, -1]], rnd).find(([a, b]) => x + a >= 0 && z + b >= 0 && x + a < n && z + b < m && p.get(X(x) + a, Z(z) + b) === '#');
    if (o) p.put(X(x) + o[0], Z(z) + o[1], rnd() < 0.35 ? 't' : '.');
  }
  // Rooms: landing, three relay halls, exit.
  const room = (cx: number, cz: number) => p.fill(X(cx) - 1, Z(cz) - 1, 3, 3);
  room(n - 1, 0); room(0, m - 1); room(n - 1, m - 1); room(Math.floor(n / 2), Math.floor(m / 2));
  p.fill(X(0) - 1, 2, 5, 5).fill(X(0), 7, 1, 2); p.put(X(0) + 1, 3, 'S').put(X(0) - 1, 6, 'R').put(X(0) + 3, 6, '4').put(X(0) + 3, 2, 'k');
  p.put(X(n - 1), Z(0), '1').put(X(0), Z(m - 1), '2').put(X(n - 1), Z(m - 1), '3');
  p.put(X(Math.floor(n / 2)), Z(Math.floor(m / 2)), 'C').put(X(Math.floor(n / 2)) + 1, Z(Math.floor(m / 2)) + 1, 'R').put(X(0) + 1, Z(m - 1) + 1, 'C').put(X(n - 1) - 1, Z(0) + 1, 'C');
  const ez = Z(Math.floor(m / 2)); p.put(X(n - 1) + 1, ez, 'G').fill(X(n - 1) + 2, ez - 1, 4, 3).put(X(n - 1) + 4, ez, 'X'); if (p.get(X(n - 1), ez) === '#') p.put(X(n - 1), ez, '.');
  // The maintenance gap: a sealed strip along the west wall.
  const gz = Z(Math.max(1, Math.floor(m / 2) - 1)); p.fill(0, gz, 2, 1); p.put(1, gz, 'P').put(2, gz, 'P'); p.name('secret', 1, gz);
  p.g[gz][0] = '#'; p.g[gz][1] = 'n'; p.g[gz][2] = 'P';
  const spots: [number, number][] = [];
  for (let x = 0; x < n; x++) for (let z = 0; z < m; z++) if (p.get(X(x), Z(z)) === '.' && x + z > 2) spots.push([X(x), Z(z)]);
  const S = shuffle(spots, rnd), items = ['H', 'H', 'H', 'H', 'H', 'e', 'k', 'd', 'd', 'f', 'f', 'f', 'f', 'z', '7', 'V', '5'];
  for (const c of items) { const q = S.pop(); if (!q) break; p.put(q[0], q[1], c); if (c === '7' || c === '5' || c === 'V') p.name(c, ...q); }
  ['mem1', 'mem2', 'mem3'].forEach((k) => { const q = S.pop(); if (q) p.name(k, ...q); });
  // Cooling hardware leaves ice behind. Everything else leaks steam.
  const cold = Math.min(16, 2 + im.cooling * 2);
  for (let i = 0; i < cold && S.length; i++) { const q = S.pop()!; p.put(q[0], q[1], '*'); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (p.get(q[0] + a, q[1] + b) === '.') p.put(q[0] + a, q[1] + b, '*'); }
  for (let i = 0; i < 4 + Math.floor(n / 3) && S.length; i++) { const q = S.pop()!; p.put(q[0], q[1], '^'); }
  return p.done();
}

/** The looping corridor sits apart from the laboratory it eventually lets you into. */
export function recursionLayout(): Layout {
  const p = new Plan(38, 34);
  p.fill(2, 2, 30, 2); p.put(4, 2, 'S').name('loopA', 2, 2).name('loopB', 31, 2);
  const L = [
    '##################################',
    '#....#....#......#......#....#...#',
    '#.C..#.k..#......#..5...#.f..#.R.#',
    '#....#....#..1...#......#....#...#',
    '#.R.......#......#......#....#...#',
    '#....#....#......#...........#.X.#',
    '##.#####.#####.#####.#####.####G##',
    '#................................#',
    '#..H....i.......i......i.....H...#',
    '#................................#',
    '####.######.######.######.####.###',
    '#......#......#......#......#....#',
    '#..e...#..i...#..2...#..i...#..V.#',
    '#......#.....................#...#',
    '#..H...#......#......#......#..H.#',
    '#......#......#......#..C...#....#',
    '###P######.######.######.####.####',
    '#......#.......................###',
    '#..n...#..H..^....7....^...H..f###',
    '#......#.......................###',
    '##################################',
  ];
  L.forEach((r, z) => [...r].forEach((c, x) => p.put(x + 2, z + 8, c)));
  p.name('lab', 4, 11).name('secret', 5, 26).name('mem1', 14, 9).name('mem2', 32, 10).name('mem3', 24, 27);
  return p.done();
}

export function singularityLayout(): Layout {
  const R = 13, C = 24, p = new Plan(C * 2 + 1, C * 2 + 1, ' ');
  for (let x = 0; x < p.w; x++) for (let z = 0; z < p.h; z++) { const d = Math.hypot(x - C, z - C); if (d < R && d > 4.6) p.put(x, z, '.'); if (d <= 4.6 && d > 3.4) p.put(x, z, 'G'); if (d <= 3.4) p.put(x, z, '.'); }
  p.put(C, C, 'O');
  const arm = (dx: number, dz: number, ch: string) => {
    for (let i = R - 1; i < 17; i++) for (let j = -1; j <= 1; j++) { const x = C + dx * i + dz * j, z = C + dz * i + dx * j; if (p.get(x, z) === ' ') p.put(x, z, i === 15 && j === 0 ? '~' : '.'); }
    for (let i = 17; i < 22; i++) for (let j = -3; j <= 3; j++) p.put(C + dx * i + dz * j, C + dz * i + dx * j, '.');
    p.put(C + dx * 20, C + dz * 20, ch);
    p.put(C + dx * 18 + dz * 3, C + dz * 18 + dx * 3, 'H').put(C + dx * 21 + dz * -3, C + dz * 21 + dx * -3, 'e');
  };
  arm(1, 0, '1'); arm(-1, 0, '2'); arm(0, -1, '3'); arm(0, 1, '4');
  p.put(C, C + 20, 'S').put(C + 2, C + 19, 'R').put(C - 2, C + 11, 'C').put(C + 18, C - 2, 'C').put(C - 18, C - 2, 'C').put(C - 2, C - 18, 'C');
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.39; p.put(Math.round(C + Math.cos(a) * 9), Math.round(C + Math.sin(a) * 9), 'i').name(`stone${i}`, Math.round(C + Math.cos(a) * 9), Math.round(C + Math.sin(a) * 9)); }
  for (const [x, z] of [[-7, 4], [7, -4], [-5, -8], [6, 8]]) p.put(C + x, C + z, 'H');
  for (const [x, z] of [[10, 3], [-10, -3], [3, 10], [-4, -10]]) p.put(C + x, C + z, 'f');
  p.put(C + 8, C + 5, '7').put(C - 8, C - 5, 'V');
  // The observation window, past a wall that is only a suggestion.
  p.put(C + 22, C, '#'); p.fill(C + 22, C - 1, 1, 3, '#').put(C + 22, C, 'P').fill(C + 23, C - 1, 2, 3).put(C + 23, C, 'n').name('secret', C + 23, C);
  p.name('mem1', C - 20, C + 2).name('mem2', C + 2, C - 20).name('mem3', C + 20, C + 2).name('centre', C, C);
  return p.done();
}

/** Rooms and corridors for the Survival mode. Deeper networks are larger and meaner. */
export function endlessLayout(seed: number, depth: number): Layout {
  const rnd = makeRng((seed ^ (depth * 7919)) >>> 0), n = Math.min(12, 6 + depth), size = 26 + Math.min(20, depth * 3), p = new Plan(size, size);
  const rooms: { x: number; z: number; w: number; h: number }[] = [];
  for (let i = 0; i < 400 && rooms.length < n; i++) {
    const w = 4 + Math.floor(rnd() * 4), h = 4 + Math.floor(rnd() * 4), x = 1 + Math.floor(rnd() * (size - w - 2)), z = 1 + Math.floor(rnd() * (size - h - 2));
    if (rooms.some((r) => x < r.x + r.w + 1 && x + w + 1 > r.x && z < r.z + r.h + 1 && z + h + 1 > r.z)) continue;
    rooms.push({ x, z, w, h });
  }
  rooms.forEach((r) => p.fill(r.x, r.z, r.w, r.h));
  const mid = (r: (typeof rooms)[0]): [number, number] => [r.x + (r.w >> 1), r.z + (r.h >> 1)];
  const dig = (a: [number, number], b: [number, number]) => { let [x, z] = a; const xFirst = rnd() < 0.5; const go = (ax: 0 | 1) => { while ((ax ? z : x) !== b[ax]) { if (ax) z += Math.sign(b[1] - z); else x += Math.sign(b[0] - x); if (p.get(x, z) === '#') p.put(x, z, '.'); } }; if (xFirst) { go(0); go(1); } else { go(1); go(0); } };
  for (let i = 1; i < rooms.length; i++) dig(mid(rooms[i - 1]), mid(rooms[i]));
  dig(mid(rooms[rooms.length - 1]), mid(rooms[0]));
  const put = (i: number, c: string, dx = 0, dz = 0) => { const [x, z] = mid(rooms[i % rooms.length]); p.put(x + dx, z + dz, c); };
  put(0, 'S'); put(0, 'R', -1, -1); put(0, 'k', 1, -1);
  const k = rooms.length; put(Math.max(1, Math.floor(k * 0.3)), '1'); put(Math.max(2, Math.floor(k * 0.55)), '2'); put(Math.max(3, Math.floor(k * 0.8)), '3'); put(k - 1, 'X', 1, 1); put(Math.floor(k / 2), 'C', -1, 1);
  const free: [number, number][] = [];
  for (const r of rooms.slice(1)) for (let x = r.x; x < r.x + r.w; x++) for (let z = r.z; z < r.z + r.h; z++) if (p.get(x, z) === '.' && x > r.x && x < r.x + r.w - 1 && (z === r.z || z === r.z + r.h - 1)) free.push([x, z]);
  const F = shuffle(free, rnd);
  for (const c of ['H', 'H', 'H', 'H', 'e', 'd', 'f', 'f', 'f', depth % 2 ? 'k' : 'z', 'R', '^', '^', ...(depth > 2 ? ['*', '*', '^', '^'] : []), 'T']) { const q = F.pop(); if (q) p.put(q[0], q[1], c); }
  return p.done();
}

export const find = (l: Layout, c: string): [number, number][] => { const o: [number, number][] = []; l.rows.forEach((r, z) => [...r].forEach((x, i) => { if (x === c) o.push([i, z]); })); return o; };
export const layoutFor = (r: RegionId, im: Imprint, seed: number, depth = 1): Layout => r === 'replica' ? replicaLayout(im) : r === 'ocean' ? oceanLayout() : r === 'depths' ? depthsLayout(im, seed) : r === 'recursion' ? recursionLayout() : r === 'singularity' ? singularityLayout() : endlessLayout(seed, depth);
