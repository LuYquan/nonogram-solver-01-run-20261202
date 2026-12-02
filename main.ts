// Nonogram solver: exact DP line solving, worklist propagation,
// dirty-set probing, and backtracking search with marginal-guided branching.
// Reads /input/<id>/puzzle.txt, writes /output/<id>/solution.txt.
import { readFileSync, readdirSync, mkdirSync, writeFileSync, rmSync, statSync } from "node:fs";
const UNKNOWN = -1, EMPTY = 0, FILLED = 1;
function parsePuzzle(text) {
  const lines = text.trim().split("\n");
  const [w, h] = lines[0].split(" ").map(Number);
  const clue = (l) => (l.trim() === "0" ? [] : l.trim().split(" ").map(Number));
  return { w, h, rows: lines.slice(1, 1 + h).map(clue), cols: lines.slice(1 + h, 1 + h + w).map(clue) };
}
function makeScratch(maxN, maxK) {
  return { canEmpty: new Uint8Array(maxN), canFill: new Uint8Array(maxN), pref: new Int32Array(maxN + 1),
    F: new Uint8Array((maxN + 1) * (maxK + 1)), B: new Uint8Array((maxN + 2) * (maxK + 1)),
    forced: new Int8Array(maxN), mayFill: new Uint8Array(maxN), mayEmpty: new Uint8Array(maxN),
    Fc: new Float64Array((maxN + 1) * (maxK + 1)), Bc: new Float64Array((maxN + 2) * (maxK + 1)),
    C: new Float64Array((maxN + 1) * (maxK + 1)) };
}
// Exact line solver (forward/backward DP). Writes deductions into S.forced; true iff feasible.
function solveLine(clue, cells, n, S) {
  const k = clue.length;
  const { canEmpty, canFill, pref, F, B, forced, mayFill, mayEmpty } = S;
  for (let i = 0; i < n; i++) { canEmpty[i] = cells[i] !== FILLED ? 1 : 0; canFill[i] = cells[i] !== EMPTY ? 1 : 0; }
  pref[0] = 0;
  for (let i = 0; i < n; i++) pref[i + 1] = pref[i] + canFill[i];
  const stride = k + 1;
  F.fill(0, 0, (n + 1) * stride);
  B.fill(0, 0, (n + 2) * stride);
  const blockFit = (s, b) => s + b <= n && pref[s + b] - pref[s] === b;
  F[0] = 1;
  for (let pos = 0; pos < n; pos++) {
    const base = pos * stride;
    for (let blk = 0; blk <= k; blk++) {
      if (!F[base + blk]) continue;
      if (canEmpty[pos]) F[(pos + 1) * stride + blk] = 1;
      if (blk < k && blockFit(pos, clue[blk])) {
        const e = pos + clue[blk];
        if (e === n) F[n * stride + blk + 1] = 1;
        else if (canEmpty[e]) F[(e + 1) * stride + blk + 1] = 1;
      }
    }
  }
  if (!F[n * stride + k]) return false;
  B[n * stride + k] = 1;
  for (let pos = n - 1; pos >= 0; pos--) {
    const base = pos * stride;
    const next = (pos + 1) * stride;
    for (let blk = k; blk >= 0; blk--) {
      if (canEmpty[pos] && B[next + blk]) B[base + blk] = 1;
      if (blk < k && blockFit(pos, clue[blk])) {
        const e = pos + clue[blk];
        if (e === n) { if (B[n * stride + blk + 1]) B[base + blk] = 1; }
        else if (canEmpty[e] && B[(e + 1) * stride + blk + 1]) B[base + blk] = 1;
      }
    }
  }
  mayFill.fill(0, 0, n);
  mayEmpty.fill(0, 0, n);
  for (let i = 0; i < n; i++) {
    if (!canEmpty[i]) { mayFill[i] = 1; continue; }
    for (let blk = 0; blk <= k; blk++) {
      if (!B[(i + 1) * stride + blk]) continue;
      if (F[i * stride + blk]) { mayEmpty[i] = 1; break; }
      if (blk >= 1) {
        const b = clue[blk - 1];
        const s = i - b;
        if (s >= 0 && F[s * stride + blk - 1] && blockFit(s, b)) { mayEmpty[i] = 1; break; }
      }
    }
  }
  for (let blk = 0; blk < k; blk++) {
    const b = clue[blk];
    for (let s = 0; s + b <= n; s++) {
      if (!F[s * stride + blk] || !blockFit(s, b)) continue;
      const e = s + b;
      const suf = e === n ? B[n * stride + blk + 1] : (canEmpty[e] && B[(e + 1) * stride + blk + 1]);
      if (!suf) continue;
      for (let i = s; i < e; i++) mayFill[i] = 1;
    }
  }
  for (let i = 0; i < n; i++) {
    if (!mayFill[i] && !mayEmpty[i]) return false;
    forced[i] = !mayEmpty[i] ? FILLED : (!mayFill[i] ? EMPTY : UNKNOWN);
  }
  return true;
}
// Count placements of a line consistent with known cells, capped at cap+1.
function countPlacements(clue, cells, n, cap, S) {
  const k = clue.length;
  const { canEmpty, canFill, pref, C } = S;
  for (let i = 0; i < n; i++) { canEmpty[i] = cells[i] !== FILLED ? 1 : 0; canFill[i] = cells[i] !== EMPTY ? 1 : 0; }
  pref[0] = 0;
  for (let i = 0; i < n; i++) pref[i + 1] = pref[i] + canFill[i];
  const blockFit = (s, b) => s + b <= n && pref[s + b] - pref[s] === b;
  C.fill(0, 0, (n + 1) * (k + 1));
  const stride = k + 1;
  C[0] = 1;
  for (let pos = 0; pos < n; pos++) {
    for (let blk = 0; blk <= k; blk++) {
      const v = C[pos * stride + blk];
      if (v === 0) continue;
      if (canEmpty[pos]) C[(pos + 1) * stride + blk] = Math.min(cap + 1, C[(pos + 1) * stride + blk] + v);
      if (blk < k && blockFit(pos, clue[blk])) {
        const e = pos + clue[blk];
        if (e === n) C[n * stride + blk + 1] = Math.min(cap + 1, C[n * stride + blk + 1] + v);
        else if (canEmpty[e]) C[(e + 1) * stride + blk + 1] = Math.min(cap + 1, C[(e + 1) * stride + blk + 1] + v);
      }
    }
  }
  return C[n * stride + k];
}
// Per-cell fill marginals of a line: fraction of consistent placements with cell i filled.
function lineMarginals(clue, cells, n, S) {
  const k = clue.length;
  const { canEmpty, canFill, pref, Fc, Bc } = S;
  for (let i = 0; i < n; i++) { canEmpty[i] = cells[i] !== FILLED ? 1 : 0; canFill[i] = cells[i] !== EMPTY ? 1 : 0; }
  pref[0] = 0;
  for (let i = 0; i < n; i++) pref[i + 1] = pref[i] + canFill[i];
  const stride = k + 1;
  Fc.fill(0, 0, (n + 1) * stride);
  Bc.fill(0, 0, (n + 2) * stride);
  const blockFit = (s, b) => s + b <= n && pref[s + b] - pref[s] === b;
  Fc[0] = 1;
  for (let pos = 0; pos < n; pos++) {
    for (let blk = 0; blk <= k; blk++) {
      const v = Fc[pos * stride + blk];
      if (v === 0) continue;
      if (canEmpty[pos]) Fc[(pos + 1) * stride + blk] += v;
      if (blk < k && blockFit(pos, clue[blk])) {
        const e = pos + clue[blk];
        if (e === n) Fc[n * stride + blk + 1] += v;
        else if (canEmpty[e]) Fc[(e + 1) * stride + blk + 1] += v;
      }
    }
  }
  const total = Fc[n * stride + k];
  if (total === 0) return null;
  Bc[n * stride + k] = 1;
  for (let pos = n - 1; pos >= 0; pos--) {
    for (let blk = k; blk >= 0; blk--) {
      let v = 0;
      if (canEmpty[pos]) v += Bc[(pos + 1) * stride + blk];
      if (blk < k && blockFit(pos, clue[blk])) {
        const e = pos + clue[blk];
        if (e === n) v += Bc[n * stride + blk + 1];
        else if (canEmpty[e]) v += Bc[(e + 1) * stride + blk + 1];
      }
      Bc[pos * stride + blk] = v;
    }
  }
  const pFill = new Float64Array(n);
  for (let blk = 0; blk < k; blk++) {
    const b = clue[blk];
    for (let s = 0; s + b <= n; s++) {
      if (!blockFit(s, b)) continue;
      const f = Fc[s * stride + blk];
      if (f === 0) continue;
      const e = s + b;
      const suf = e === n ? (blk + 1 === k ? 1 : 0) : Bc[(e + 1) * stride + blk + 1];
      if (suf === 0) continue;
      const wgt = (f * suf) / total;
      for (let i = s; i < e; i++) pFill[i] += wgt;
    }
  }
  return pFill;
}
// Enumerate placements (Int8Array 0/1) consistent with known cells, up to limit.
function enumPlacements(clue, cells, n, limit) {
  const out = [];
  const line = new Int8Array(n);
  const k = clue.length;
  const rec = (blk, pos) => {
    if (out.length >= limit) return;
    if (blk === k) {
      for (let i = pos; i < n; i++) if (cells[i] === FILLED) return;
      out.push(Int8Array.from(line));
      return;
    }
    const b = clue[blk];
    let rem = 0;
    for (let j = blk; j < k; j++) rem += clue[j] + (j > blk ? 1 : 0);
    for (let s = pos; s + rem <= n; s++) {
      let ok = true;
      for (let i = pos; i < s; i++) if (cells[i] === FILLED) { ok = false; break; }
      if (!ok) break;
      for (let i = s; i < s + b; i++) if (cells[i] === EMPTY) { ok = false; break; }
      if (!ok) continue;
      for (let i = s; i < s + b; i++) line[i] = 1;
      const e = s + b;
      if (e < n && cells[e] === FILLED) { for (let i = s; i < s + b; i++) line[i] = 0; continue; }
      rec(blk + 1, e + 1);
      for (let i = s; i < s + b; i++) line[i] = 0;
      if (out.length >= limit) return;
    }
  };
  rec(0, 0);
  return out;
}
// Solver state: one work budget (line solves) shared by propagation, probing and search.
function makeSolver(budget) {
  let work = 0;
  const B = budget;
  const trail = [];
  let known = 0;
  const queue = [];
  const inQ = new Uint8Array(1024);
  const buf = new Int8Array(256);
  function setCell(grid, cell, v) {
    grid[cell] = v;
    trail.push(cell);
    known++;
  }
  function undoTo(grid, len) {
    while (trail.length > len) {
      grid[trail.pop()] = UNKNOWN;
      known--;
    }
  }
  // Worklist propagation on the shared grid. seedIds null = all lines.
  // Returns 'solved' | 'stuck' | 'bad' | 'budget'. Set cells go on the trail.
  function propagate(grid, w, h, rows, cols, S, seedIds) {
    queue.length = 0;
    inQ.fill(0, 0, w + h);
    let qh = 0;
    if (seedIds) { for (const id of seedIds) { queue.push(id); inQ[id] = 1; } }
    else for (let i = 0; i < w + h; i++) { queue.push(i); inQ[i] = 1; }
    while (qh < queue.length) {
      const id = queue[qh++];
      inQ[id] = 0;
      if (work > B) return "budget";
      work++;
      let isRow, idx, n, clue;
      if (id < h) { isRow = true; idx = id; n = w; clue = rows[idx]; for (let x = 0; x < w; x++) buf[x] = grid[idx * w + x]; }
      else { isRow = false; idx = id - h; n = h; clue = cols[idx]; for (let y = 0; y < h; y++) buf[y] = grid[y * w + idx]; }
      if (!solveLine(clue, buf, n, S)) return "bad";
      for (let i = 0; i < n; i++) {
        const v = S.forced[i];
        if (v === UNKNOWN) continue;
        const cell = isRow ? idx * w + i : i * w + idx;
        if (grid[cell] === UNKNOWN) {
          setCell(grid, cell, v);
          const cross = isRow ? h + i : i;
          if (!inQ[cross]) { queue.push(cross); inQ[cross] = 1; }
        }
      }
    }
    return known === w * h ? "solved" : "stuck";
  }
  // Probe one cell (shared grid, self-undoing). Returns { st, solution? }.
  function probe(grid, w, h, rows, cols, S, cell, v) {
    const mark = trail.length;
    setCell(grid, cell, v);
    const y = Math.floor(cell / w), x = cell % w;
    const st = propagate(grid, w, h, rows, cols, S, [y, h + x]);
    if (st === "solved") {
      const sol = Int8Array.from(grid);
      undoTo(grid, mark);
      return { st, solution: sol };
    }
    undoTo(grid, mark);
    return { st };
  }
  function search(grid, w, h, rows, cols, S, seedIds, dirtyFrom) {
    const mark = trail.length;
    const st = propagate(grid, w, h, rows, cols, S, seedIds || null);
    if (st === "solved") return grid;
    if (st === "bad" || st === "budget") { undoTo(grid, mark); return null; }
    // Initial probe candidates: dirty rows/columns since dirtyFrom, else all unknowns.
    const dirtyMark = (cell, set) => {
      const y = Math.floor(cell / w), x = cell % w;
      for (let xx = 0; xx < w; xx++) { const c2 = y * w + xx; if (grid[c2] === UNKNOWN) set.add(c2); }
      for (let yy = 0; yy < h; yy++) { const c2 = yy * w + x; if (grid[c2] === UNKNOWN) set.add(c2); }
    };
    let candidates = [];
    if (dirtyFrom === undefined || dirtyFrom < 0) {
      for (let c = 0; c < w * h; c++) if (grid[c] === UNKNOWN) candidates.push(c);
    } else {
      const set = new Set();
      for (let t = dirtyFrom; t < trail.length; t++) dirtyMark(trail[t], set);
      candidates = [...set];
    }
    // Dirty-set probing to fixpoint.
    for (;;) {
      if (work > B) { undoTo(grid, mark); return null; }
      const nextDirty = new Set();
      let hit = false;
      for (const cell of candidates) {
        if (grid[cell] !== UNKNOWN) continue;
        if (work > B) { undoTo(grid, mark); return null; }
        const r1 = probe(grid, w, h, rows, cols, S, cell, FILLED);
        if (r1.st === "solved") return r1.solution;
        if (r1.st === "budget") { undoTo(grid, mark); return null; }
        if (r1.st === "bad") {
          const m2 = trail.length;
          setCell(grid, cell, EMPTY);
          const st2 = propagate(grid, w, h, rows, cols, S, [Math.floor(cell / w), h + (cell % w)]);
          if (st2 === "solved") return grid;
          if (st2 === "bad" || st2 === "budget") { undoTo(grid, mark); return null; }
          hit = true;
          dirtyMark(cell, nextDirty);
          for (let t = m2; t < trail.length; t++) dirtyMark(trail[t], nextDirty);
          continue;
        }
        const r0 = probe(grid, w, h, rows, cols, S, cell, EMPTY);
        if (r0.st === "solved") return r0.solution;
        if (r0.st === "budget") { undoTo(grid, mark); return null; }
        if (r0.st === "bad") {
          const m2 = trail.length;
          setCell(grid, cell, FILLED);
          const st2 = propagate(grid, w, h, rows, cols, S, [Math.floor(cell / w), h + (cell % w)]);
          if (st2 === "solved") return grid;
          if (st2 === "bad" || st2 === "budget") { undoTo(grid, mark); return null; }
          hit = true;
          dirtyMark(cell, nextDirty);
          for (let t = m2; t < trail.length; t++) dirtyMark(trail[t], nextDirty);
          continue;
        }
      }
      if (!hit) break;
      candidates = [...nextDirty];
      if (candidates.length === 0) break;
    }
    // Fresh best-line scan (fewest consistent placements).
    let best = null;
    const buf2 = new Int8Array(Math.max(w, h));
    for (let y = 0; y < h; y++) {
      let unk = 0;
      for (let x = 0; x < w; x++) { buf2[x] = grid[y * w + x]; if (buf2[x] === UNKNOWN) unk++; }
      if (!unk) continue;
      work++;
      const c = countPlacements(rows[y], buf2, w, 64, S);
      if (c <= 1) continue;
      if (!best || c < best.count) best = { isRow: true, idx: y, count: c };
      if (c <= 2) break;
    }
    for (let x = 0; x < w; x++) {
      let unk = 0;
      for (let y = 0; y < h; y++) { buf2[y] = grid[y * w + x]; if (buf2[y] === UNKNOWN) unk++; }
      if (!unk) continue;
      work++;
      const c = countPlacements(cols[x], buf2, h, 64, S);
      if (c <= 1) continue;
      if (!best || c < best.count) best = { isRow: false, idx: x, count: c };
      if (c <= 2) break;
    }
    if (!best) {
      if (known === w * h) return grid;
      undoTo(grid, mark);
      return null;
    }
    const n = best.isRow ? w : h;
    const cells = new Int8Array(n);
    if (best.isRow) for (let x = 0; x < w; x++) cells[x] = grid[best.idx * w + x];
    else for (let y = 0; y < h; y++) cells[y] = grid[y * w + best.idx];
    if (best.count <= 64) {
      const pls = enumPlacements(best.isRow ? rows[best.idx] : cols[best.idx], cells, n, 64);
      const pCross = new Float64Array(n);
      const cbuf = new Int8Array(Math.max(w, h));
      for (let i = 0; i < n; i++) {
        if (cells[i] !== UNKNOWN) { pCross[i] = cells[i] === FILLED ? 1 : 0; continue; }
        let m = null;
        if (best.isRow) {
          for (let y = 0; y < h; y++) cbuf[y] = grid[y * w + i];
          work++;
          m = lineMarginals(cols[i], cbuf, h, S);
          pCross[i] = m ? m[best.idx] : 0.5;
        } else {
          for (let x = 0; x < w; x++) cbuf[x] = grid[i * w + x];
          work++;
          m = lineMarginals(rows[i], cbuf, w, S);
          pCross[i] = m ? m[best.idx] : 0.5;
        }
      }
      const scored = pls.map((pl) => {
        let sc = 0;
        for (let i = 0; i < n; i++) {
          const p = Math.min(0.999999, Math.max(0.000001, pCross[i]));
          sc += pl[i] ? Math.log(p) : Math.log(1 - p);
        }
        return { pl, sc };
      });
      scored.sort((a, b) => b.sc - a.sc);
      for (const { pl } of scored) {
        if (work > B) { undoTo(grid, mark); return null; }
        const m2 = trail.length;
        const seeds = [];
        if (best.isRow) {
          for (let x = 0; x < w; x++) {
            const c = best.idx * w + x;
            if (grid[c] === UNKNOWN) { setCell(grid, c, pl[x]); seeds.push(h + x); }
          }
        } else {
          for (let y = 0; y < h; y++) {
            const c = y * w + best.idx;
            if (grid[c] === UNKNOWN) { setCell(grid, c, pl[y]); seeds.push(y); }
          }
        }
        const r = search(grid, w, h, rows, cols, S, seeds, m2);
        if (r) return r;
        undoTo(grid, m2);
      }
      undoTo(grid, mark);
      return null;
    }
    // Cell branch: most confident unknown cell of the best line, likelier value first.
    let ci = -1, ciP = 0.5, ciScore = -1;
    {
      const cbuf = new Int8Array(Math.max(w, h));
      for (let i = 0; i < n; i++) {
        if (cells[i] !== UNKNOWN) continue;
        let m = null;
        if (best.isRow) {
          for (let y = 0; y < h; y++) cbuf[y] = grid[y * w + i];
          work++;
          m = lineMarginals(cols[i], cbuf, h, S);
          const p = m ? m[best.idx] : 0.5;
          const s = Math.abs(p - 0.5);
          if (s > ciScore) { ciScore = s; ci = best.idx * w + i; ciP = p; }
        } else {
          for (let x = 0; x < w; x++) cbuf[x] = grid[i * w + x];
          work++;
          m = lineMarginals(rows[i], cbuf, w, S);
          const p = m ? m[best.idx] : 0.5;
          const s = Math.abs(p - 0.5);
          if (s > ciScore) { ciScore = s; ci = i * w + best.idx; ciP = p; }
        }
      }
    }
    if (ci < 0) { undoTo(grid, mark); return null; }
    const first = ciP >= 0.5 ? FILLED : EMPTY;
    for (const v of [first, 1 - first]) {
      if (work > B) { undoTo(grid, mark); return null; }
      const m2 = trail.length;
      setCell(grid, ci, v);
      const r = search(grid, w, h, rows, cols, S, [Math.floor(ci / w), h + (ci % w)], m2);
      if (r) return r;
      undoTo(grid, m2);
    }
    undoTo(grid, mark);
    return null;
  }
  // Solve one puzzle; returns a solved grid, or null when the budget runs out.
  function solvePuzzle(p, S) {
    const { w, h, rows, cols } = p;
    const grid = new Int8Array(w * h).fill(UNKNOWN);
    trail.length = 0;
    known = 0;
    const r = search(grid, w, h, rows, cols, S, null, -1);
    return r ? Int8Array.from(r) : null;
  }
  // Propagation-only grid (fallback when search runs out of budget).
  function fallbackGrid(p, S) {
    const { w, h, rows, cols } = p;
    const grid = new Int8Array(w * h).fill(UNKNOWN);
    trail.length = 0;
    known = 0;
    propagate(grid, w, h, rows, cols, S, null);
    return grid;
  }
  return { solvePuzzle, fallbackGrid, get work() { return work; } };
}
// Per-puzzle work cap by size (max side), in line solves.
function puzzleCap(p) {
  const side = Math.max(p.w, p.h);
  if (side <= 30) return 150000;
  if (side <= 50) return 400000;
  return 100000;
}
// Whole-set work cap, in line solves: keeps the run well inside the 60 s wall.
const TOTAL_WORK = 500000;
function main() {
  const inputDir = process.env.MAKEFUN_INPUT_DIR ?? "/input";
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  mkdirSync(outputDir, { recursive: true });
  // Clear the output directory's CONTENTS only; never remove the directory itself.
  for (const e of readdirSync(outputDir)) rmSync(outputDir + "/" + e, { recursive: true, force: true });
  const ids = readdirSync(inputDir).filter((id) => {
    try { return statSync(inputDir + "/" + id).isDirectory(); } catch { return false; }
  }).sort();
  const puzzles = ids.map((id) => ({ id, p: parsePuzzle(readFileSync(inputDir + "/" + id + "/puzzle.txt", "utf8")) }));
  // Smallest first, so the solvable puzzles bank their work before the hard ones.
  puzzles.sort((a, b) => (Math.max(a.p.w, a.p.h) - Math.max(b.p.w, b.p.h)) || (a.id < b.id ? -1 : 1));
  let remaining = TOTAL_WORK;
  for (const { id, p } of puzzles) {
    const maxK = Math.max(...p.rows.map((r) => r.length), ...p.cols.map((r) => r.length));
    const S = makeScratch(Math.max(p.w, p.h), maxK);
    const cap = Math.min(puzzleCap(p), remaining);
    const solver = makeSolver(Math.max(0, cap));
    let grid = null;
    if (cap > 0) grid = solver.solvePuzzle(p, S);
    if (!grid) grid = solver.fallbackGrid(p, S);
    remaining -= solver.work;
    if (remaining < 0) remaining = 0;
    const outDir = outputDir + "/" + id;
    mkdirSync(outDir, { recursive: true });
    const lines = [];
    for (let y = 0; y < p.h; y++) {
      let row = "";
      for (let x = 0; x < p.w; x++) row += grid[y * p.w + x] === FILLED ? "#" : ".";
      lines.push(row);
    }
    writeFileSync(outDir + "/solution.txt", lines.join("\n") + "\n", "utf8");
  }
}
main();
//>>
