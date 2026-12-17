import { homedir } from "node:os";
import { readFileSync } from "node:fs";

export const root = process.env.WORK || homedir() + "/dev/okort-out";
function square(x, y, size) {
  return Array.from({ length: size ** 2 }, (_, i) => [x + (i % size), y + Math.floor(i / size)]);
}
export const entries = process.env.GRID
  ? JSON.parse(readFileSync(process.env.GRID, "utf8"))
  : [...square(549, 6293, 5), ...square(532, 6220, 2)];
export const cells = entries.map((cell) =>
  cell.length === 3 && Number.isSafeInteger(cell[2]) && cell[2] > 0 ? cell.slice(0, 2) : cell,
);
if (
  !cells.length ||
  new Set(cells.map(String)).size !== cells.length ||
  cells.some((c) => c.length !== 2 || !c.every(Number.isInteger))
)
  throw Error("Invalid grid");

export async function eachCell(task) {
  const queue = cells.entries();
  const jobs = Number(process.env.JOBS || 2);
  if (!Number.isInteger(jobs) || jobs < 1) throw Error("Invalid JOBS");
  await Promise.all(
    Array.from({ length: jobs }, async () => {
      for (const [i, [x, y]] of queue) {
        const start = Date.now();
        const id = y + "_" + x;
        try {
          await task(x * 1000, y * 1000, id, i);
          console.log(i + 1, "/", cells.length, id, (Date.now() - start) / 1000, "s");
        } catch (error) {
          console.error(id, error.message);
          process.exitCode = 1;
        }
      }
    }),
  );
}
