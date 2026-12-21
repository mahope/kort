// Archive metadata lists covered 1 km cells as runs along each row: [east, north, count]
// covers east … east + count - 1 at that north. 17,740 cells take 40 KB gzipped as pairs
// and under 2 KB as runs. Mirrors src/lib/map/okort.ts (cellsFromRuns).

/** [[east, north], …] in any order → runs sorted by north, then east. */
export function toRuns(cells) {
  const sorted = [...cells].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const runs = [];
  for (const [e, n] of sorted) {
    const last = runs.at(-1);
    if (last && last[1] === n && last[0] + last[2] === e) last[2]++;
    else if (last && last[1] === n && last[0] + last[2] > e) throw Error("Duplicate cell " + e + "," + n);
    else runs.push([e, n, 1]);
  }
  return runs;
}

/** Runs → [[east, north], …] sorted by north, then east. */
export function fromRuns(runs) {
  if (!Array.isArray(runs)) throw Error("Invalid cell runs");
  const cells = [];
  for (const run of runs) {
    if (!Array.isArray(run) || run.length !== 3 || !run.every(Number.isInteger) || run[2] < 1) throw Error("Invalid cell run");
    for (let i = 0; i < run[2]; i++) cells.push([run[0] + i, run[1]]);
  }
  return cells;
}
