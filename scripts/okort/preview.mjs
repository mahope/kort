import { createServer } from "node:http";
import { createReadStream, statSync } from "node:fs";
import { spawn } from "node:child_process";
import { root } from "./grid.mjs";

const path = root + "/okort-pilot.pmtiles";
const { size } = statSync(path);
const server = createServer((req, res) => {
  const match = req.headers.range?.match(/^bytes=(\d+)-(\d+)$/);
  if (!match || req.url !== "/okort-pilot.pmtiles") return res.writeHead(404).end();
  const start = Number(match[1]),
    end = Math.min(size - 1, Number(match[2]));
  if (start > end) return res.writeHead(416).end();
  res.writeHead(206, {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Expose-Headers": "Content-Range",
    "Content-Range": `bytes ${start}-${end}/${size}`,
    "Content-Length": end - start + 1,
    "Content-Type": "application/octet-stream",
  });
  createReadStream(path, { start, end }).pipe(res);
});
server.listen(0, "127.0.0.1", () => {
  const url = `http://127.0.0.1:${server.address().port}/okort-pilot.pmtiles`;
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-H", "127.0.0.1", "-p", "0"], {
    stdio: "inherit",
    env: { ...process.env, NEXT_PUBLIC_OKORT_URL: url },
  });
  child.on("exit", (code) => {
    server.close();
    process.exitCode = code ?? 1;
  });
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
});
