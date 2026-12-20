// Polite client for Datafordeler's raster downloads and the GeoDanmark WFS (DTM fallback run).
// Datafordeler closed our first user on 18 Dec 2026 over load, so every limit here is fixed and low:
// at most two requests in flight, a cap on requests per minute and on MB/s for the whole process
// (every body, JSON included), and requests only inside the agreed night window (22-05
// Europe/Copenhagen). A 401/403 halts every request in the process at once, and so does 05:00.
import { createWriteStream } from "node:fs";
import { readFile, rename, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { setTimeout as wait } from "node:timers/promises";

const number = (name, fallback, max) => {
  const value = Number(process.env[name] ?? fallback);
  if (!(value > 0) || value > max) throw Error(name + " must be between 0 and " + max);
  return value;
};
// Hard ceilings: JOBS 2 and 4 MB/s are what was agreed after the shutdown, not tuning knobs.
export const JOBS = number("JOBS", 2, 2);
let perMinute = number("CALLS_PER_MIN", 20, 60);
const MBPS = number("MAX_MBPS", 4, 4);

/** Thrown for 401/403 or a missing key: the caller must stop everything and tell a human. */
export class AuthError extends Error {}
/** Thrown when the night window has closed; the caller resumes next night. */
export class WindowClosed extends Error {}

function clock(t) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Copenhagen", hour: "numeric", minute: "numeric", hourCycle: "h23" })
    .formatToParts(t);
  return Object.fromEntries(parts.filter(p => p.type !== "literal").map(p => [p.type, Number(p.value)]));
}
/** 22:00-05:00 Copenhagen time: transfers may run. */
export function inNightWindow(t = new Date()) {
  const { hour } = clock(t);
  return hour >= 22 || hour < 5;
}
/** New requests stop at 04:45, so a transfer that has started can finish before 05:00. */
export function mayStart(t = new Date()) {
  const { hour, minute } = clock(t);
  return hour >= 22 || hour < 4 || (hour === 4 && minute < 45);
}

let key;
async function apiKey() {
  try {
    key ??= (await readFile(process.env.KEY_FILE || homedir() + "/.config/kort/datafordeler.key", "utf8")).trim();
  } catch {
    throw halt(new AuthError("API key file unreadable"));
  }
  if (!key) throw halt(new AuthError("API key file empty"));
  return key;
}

// After a 401/403 every slot and every open transfer fails with the same error.
let halted;
const abort = new AbortController();
function halt(error) {
  halted ??= error;
  abort.abort(halted);
  return halted;
}

// At 05:00 every open transfer is aborted, even one that is waiting for the server.
let closed;
const closing = new AbortController();
let watcher;
function watchWindow() {
  watcher ??= setInterval(() => {
    if (inNightWindow()) return;
    closed ??= new WindowClosed("Night window closed during a transfer");
    closing.abort(closed);
  }, 5000).unref();
}
const fatal = () => halted ?? closed;

// One shared schedule for request starts and one shared byte budget.
let nextStart = 0;
async function slot() {
  for (;;) {
    if (halted) throw halted;
    if (!mayStart()) throw new WindowClosed("Outside the night window");
    const now = Date.now();
    if (now >= nextStart) {
      nextStart = now + 60000 / perMinute;
      return;
    }
    await wait(nextStart - now);
  }
}
// The next moment the byte budget is free. Idle time is never saved up as a burst allowance.
let free = 0;
async function account(n) {
  if (fatal()) throw fatal();
  if (!inNightWindow()) throw (closed ??= new WindowClosed("Night window closed during a transfer"));
  free = Math.max(free, Date.now()) + n / (MBPS * 1e6) * 1000;
  const ahead = free - Date.now();
  if (ahead > 0) await wait(ahead);
}

export const stats = { requests: 0, bytes: 0, throttled: 0, failed: 0 };

async function* chunks(response) {
  for await (const chunk of response.body) {
    stats.bytes += chunk.length;
    await account(chunk.length);
    yield chunk;
  }
}

/** Parse a JSON body read through the byte budget. */
export async function readJson(response) {
  const parts = [];
  for await (const chunk of chunks(response)) parts.push(chunk);
  return JSON.parse(Buffer.concat(parts).toString("utf8"));
}

/**
 * GET endpoint?params with the key appended. consume(response) returns the result; it may throw
 * to retry a bad body. Retries 408/429/5xx and network errors with backoff, halving the request
 * rate after each 429/5xx. Never logs the URL (it carries the key).
 */
export async function get(endpoint, params, consume, { label = endpoint.split("/").pop(), attempts = 6 } = {}) {
  let status;
  for (let attempt = 0; attempt < attempts; attempt++) {
    await slot();
    let retryAfter = 0;
    status = undefined;
    try {
      const url = new URL(endpoint);
      url.search = new URLSearchParams({ ...params, apikey: await apiKey() });
      watchWindow();
      stats.requests++;
      const signal = AbortSignal.any([AbortSignal.timeout(1800000), abort.signal, closing.signal]);
      const response = await fetch(url, { signal, redirect: "error" });
      status = response.status;
      if (status === 401 || status === 403) {
        halt(new AuthError(label + " HTTP " + status));
        await response.body?.cancel().catch(() => {});
        throw halted;
      }
      if (response.ok) {
        try {
          return await consume(response);
        } catch (error) {
          if (fatal() || error instanceof WindowClosed) throw fatal() ?? error;
          status = "invalid body";
        }
      } else {
        retryAfter = Number(response.headers.get("retry-after")) || 0;
        await response.body?.cancel().catch(() => {});
        if (status >= 400 && status < 500 && status !== 408 && status !== 429) break;
        stats.throttled++;
        // Back off for the rest of the process, not just this request.
        perMinute = Math.max(2, perMinute / 2);
      }
    } catch (error) {
      if (fatal()) throw fatal();
      if (error instanceof WindowClosed) throw error;
      status ??= "unavailable";
    }
    if (attempt < attempts - 1) {
      const backoff = Math.min(300, 15 * 2 ** attempt) * (0.5 + Math.random());
      console.error(label + " HTTP " + status + ", retry " + (attempt + 1) + " in " + Math.round(backoff) + " s");
      await wait(1000 * Math.max(backoff, Math.min(retryAfter, 600)), undefined, { signal: AbortSignal.any([abort.signal, closing.signal]) }).catch(() => {});
      if (fatal()) throw fatal();
    }
  }
  stats.failed++;
  throw Error(label + " failed, HTTP " + status);
}

/** Stream a response body to path (via .part) inside the byte budget, then validate(path) before renaming. */
export async function save(response, path, validate) {
  const tmp = path + ".part";
  const out = createWriteStream(tmp);
  try {
    for await (const chunk of chunks(response))
      if (!out.write(chunk)) await new Promise(ok => out.once("drain", ok));
    await new Promise((ok, fail) => out.end(error => (error ? fail(error) : ok())));
    if (validate && !(await validate(tmp))) throw Error("Invalid download");
    await rename(tmp, path);
  } catch (error) {
    out.destroy();
    await rm(tmp, { force: true });
    throw error;
  }
}

/** Run task over items with at most JOBS in flight; stops at the first AuthError or WindowClosed. */
export async function pool(items, task) {
  const queue = items[Symbol.iterator]();
  let fatal;
  await Promise.all(Array.from({ length: JOBS }, async () => {
    for (const item of queue) {
      if (fatal || halted) return;
      try {
        await task(item);
      } catch (error) {
        if (halted || error instanceof WindowClosed) {
          fatal ??= halted ?? error;
          return;
        }
        console.error(error.message);
        process.exitCode = 1;
      }
    }
  }));
  if (halted || fatal) throw halted ?? fatal;
}

/** Exit codes the night wrapper acts on: 3 = key refused (STOP + alert), 4 = window closed (resume next night). */
export function exitFor(error) {
  if (error instanceof AuthError) {
    console.error("AUTH", error.message);
    process.exit(3);
  }
  if (error instanceof WindowClosed) {
    console.error("WINDOW closed, resume next night");
    process.exit(4);
  }
  throw error;
}
