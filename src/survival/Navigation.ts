/** Walkable grid with A* and line-of-walk smoothing. Shared by lab robots and hostile entities. */
export class NavGrid {
  private open: Uint8Array;
  constructor(public w: number, public h: number, public cell: number, public ox = 0, public oz = 0) { this.open = new Uint8Array(w * h); }
  set(x: number, z: number, v: boolean) { if (x >= 0 && z >= 0 && x < this.w && z < this.h) this.open[z * this.w + x] = v ? 1 : 0; }
  is(x: number, z: number) { return x >= 0 && z >= 0 && x < this.w && z < this.h && this.open[z * this.w + x] === 1; }
  toCell(x: number, z: number): [number, number] { return [Math.floor((x - this.ox) / this.cell), Math.floor((z - this.oz) / this.cell)]; }
  toWorld(cx: number, cz: number): [number, number] { return [this.ox + (cx + 0.5) * this.cell, this.oz + (cz + 0.5) * this.cell]; }
  walkable(x: number, z: number) { const [a, b] = this.toCell(x, z); return this.is(a, b); }
  /** Closest open cell to a point. */
  nearest(x: number, z: number, max = 8): [number, number] | null {
    const [cx, cz] = this.toCell(x, z);
    if (this.is(cx, cz)) return [cx, cz];
    let best: [number, number] | null = null, bd = Infinity;
    for (let r = 1; r <= max && !best; r++) for (let i = -r; i <= r; i++) for (const [a, b] of [[cx + i, cz - r], [cx + i, cz + r], [cx - r, cz + i], [cx + r, cz + i]] as const) if (this.is(a, b)) { const [wx, wz] = this.toWorld(a, b); const d = Math.hypot(wx - x, wz - z); if (d < bd) { bd = d; best = [a, b]; } }
    return best;
  }
  /** True when a straight walk between two points stays on open cells. */
  line(ax: number, az: number, bx: number, bz: number): boolean {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / (this.cell * 0.2));
    const px = d ? (-(bz - az) / d) * 0.32 : 0, pz = d ? ((bx - ax) / d) * 0.32 : 0;
    for (let i = 0; i <= n; i++) { const t = n ? i / n : 0, x = ax + (bx - ax) * t, z = az + (bz - az) * t; if (!this.walkable(x + px, z + pz) || !this.walkable(x - px, z - pz)) return false; }
    return true;
  }
  /** Path as world points, or null when unreachable. */
  path(ax: number, az: number, bx: number, bz: number): [number, number][] | null {
    const s = this.nearest(ax, az), e = this.nearest(bx, bz);
    if (!s || !e) return null;
    const W = this.w, start = s[1] * W + s[0], goal = e[1] * W + e[0];
    const g = new Map<number, number>([[start, 0]]), from = new Map<number, number>();
    const heap: [number, number][] = [[0, start]];
    const push = (f: number, n: number) => { heap.push([f, n]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { let m = i; const l = 2 * i + 1, r = l + 1; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    const H = (n: number) => { const dx = Math.abs((n % W) - e[0]), dz = Math.abs(Math.floor(n / W) - e[1]); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    const closed = new Set<number>();
    let found = start === goal;
    while (heap.length && !found) {
      const n = pop()[1];
      if (n === goal) { found = true; break; }
      if (closed.has(n)) continue;
      closed.add(n);
      const x = n % W, z = Math.floor(n / W);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        if (!dx && !dz) continue;
        if (!this.is(x + dx, z + dz) || (dx && dz && (!this.is(x + dx, z) || !this.is(x, z + dz)))) continue;
        const m = (z + dz) * W + x + dx, c = g.get(n)! + (dx && dz ? 1.414 : 1);
        if (c < (g.get(m) ?? Infinity)) { g.set(m, c); from.set(m, n); push(c + H(m), m); }
      }
    }
    if (!found) return null;
    const pts: [number, number][] = [];
    for (let n: number | undefined = goal; n !== undefined; n = from.get(n)) pts.push(this.toWorld(n % W, Math.floor(n / W)));
    pts.reverse();
    if (this.walkable(bx, bz)) pts.push([bx, bz]);
    // String pulling: drop points that can be skipped in a straight walk.
    const out: [number, number][] = [];
    let i = 0, cur: [number, number] = [ax, az];
    while (i < pts.length) { let j = Math.min(pts.length - 1, i + 14); while (j > i && !this.line(cur[0], cur[1], pts[j][0], pts[j][1])) j--; out.push(pts[j]); cur = pts[j]; i = j + 1; }
    return out;
  }
  randomOpen(rnd: () => number): [number, number] {
    for (let i = 0; i < 400; i++) { const x = Math.floor(rnd() * this.w), z = Math.floor(rnd() * this.h); if (this.is(x, z)) return this.toWorld(x, z); }
    return this.toWorld(0, 0);
  }
}
