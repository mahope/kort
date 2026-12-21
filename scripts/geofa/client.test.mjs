// @vitest-environment node
import { describe, expect, test } from "vitest";
import { clean, codeList, createGeofaClient, GeofaStopError } from "./client.mjs";

function fakeFetch(answers) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push(JSON.parse(init.body));
    const a = answers.shift();
    if (a instanceof Error) throw a;
    return { status: a.status, ok: a.status < 400, text: async () => JSON.stringify(a.body) };
  };
  return { impl, calls };
}

const quiet = { sleepImpl: async () => {}, minIntervalMs: 0, retryDelayMs: 0 };

describe("GeoFA client", () => {
  test("posts the query and returns the rows", async () => {
    const { impl, calls } = fakeFetch([{ status: 200, body: { data: [{ a: 1 }] } }]);
    const client = createGeofaClient({ ...quiet, fetchImpl: impl });
    expect(await client.sql("select 1", { srs: 25832 })).toEqual([{ a: 1 }]);
    expect(calls).toEqual([{ q: "select 1", srs: 25832 }]);
  });

  test("stops at once on 401, 403 and 429, without retrying", async () => {
    for (const status of [401, 403, 429]) {
      const { impl, calls } = fakeFetch([{ status, body: { message: "no" } }, { status: 200, body: { data: [] } }]);
      const client = createGeofaClient({ ...quiet, fetchImpl: impl });
      await expect(client.sql("select 1")).rejects.toBeInstanceOf(GeofaStopError);
      expect(calls).toHaveLength(1);
    }
  });

  test("retries a 5xx a limited number of times", async () => {
    const { impl, calls } = fakeFetch([
      { status: 502, body: {} },
      { status: 200, body: { data: [{ ok: true }] } },
    ]);
    const client = createGeofaClient({ ...quiet, fetchImpl: impl });
    expect(await client.sql("select 1")).toEqual([{ ok: true }]);
    expect(calls).toHaveLength(2);

    const failing = fakeFetch([{ status: 500, body: {} }, { status: 500, body: {} }, { status: 500, body: {} }, { status: 200, body: { data: [] } }]);
    const c2 = createGeofaClient({ ...quiet, retries: 2, fetchImpl: failing.impl });
    await expect(c2.sql("select 1")).rejects.toThrow(/500/);
    expect(failing.calls).toHaveLength(3);
  });

  test("keeps a fixed pause between requests", async () => {
    const waits = [];
    const { impl } = fakeFetch([{ status: 200, body: { data: [] } }, { status: 200, body: { data: [] } }]);
    const client = createGeofaClient({ fetchImpl: impl, minIntervalMs: 2000, sleepImpl: async (ms) => waits.push(ms) });
    await client.sql("a");
    await client.sql("b");
    expect(waits).toHaveLength(1);
    expect(waits[0]).toBeGreaterThan(1900);
  });

  test("pages with ORDER BY, LIMIT and OFFSET until a short page", async () => {
    const { impl, calls } = fakeFetch([
      { status: 200, body: { data: [{ i: 1 }, { i: 2 }] } },
      { status: 200, body: { data: [{ i: 3 }] } },
    ]);
    const client = createGeofaClient({ ...quiet, fetchImpl: impl });
    expect(await client.sqlAll("select * from t", { pageSize: 2 })).toEqual([{ i: 1 }, { i: 2 }, { i: 3 }]);
    expect(calls.map((c) => c.q)).toEqual([
      "select * from t order by objekt_id limit 2 offset 0",
      "select * from t order by objekt_id limit 2 offset 2",
    ]);
  });

  test("an error body is an error, not an empty result", async () => {
    const { impl } = fakeFetch([{ status: 400, body: { success: false, message: "syntax error" } }]);
    await expect(createGeofaClient({ ...quiet, fetchImpl: impl }).sql("x")).rejects.toThrow(/syntax error/);
  });
});

test("codeList only takes integers", () => {
  expect(codeList([3012, 1022])).toBe("(3012,1022)");
  expect(() => codeList(["1; drop table x"])).toThrow();
  expect(() => codeList([])).toThrow();
});

test("clean trims GeoFA's padded text and drops blanks", () => {
  expect(clean("  Shelter   ved  søen  ")).toBe("Shelter ved søen");
  expect(clean("      ")).toBeUndefined();
  expect(clean(null)).toBeUndefined();
});
