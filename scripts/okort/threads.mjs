// Imported first by pack.mjs. sharp runs every encode on libuv's thread pool, which defaults to
// four threads whatever JOBS says, and can only be sized before its first use: setting it later
// in pack.mjs has no effect. An explicit UV_THREADPOOL_SIZE wins.
import { availableParallelism } from "node:os";

process.env.UV_THREADPOOL_SIZE ||= String(Math.max(4, Number(process.env.JOBS) || Math.min(8, availableParallelism() - 2)));
