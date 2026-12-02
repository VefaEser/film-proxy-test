import test from "node:test";
import assert from "node:assert/strict";
import { createTavilyManager } from "../tavily-manager.js";

const env = {
  TAVILY_API_KEY: "key-one",
  TAVILY_API_KEY_2: "key-two",
  TAVILY_API_KEY_3: "key-three",
};

function jsonResponse(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

test("Tavily distributes consecutive requests across all configured keys", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const used = [];
  globalThis.fetch = async (_url, options) => {
    used.push(JSON.parse(options.body).api_key);
    return jsonResponse({ results: [{ title: "ok", url: `https://example.com/${used.length}`, content: "ok", score: 0.9 }] });
  };

  const manager = createTavilyManager({ minIntervalMsPerKey: 0 });
  await manager.search(env, "query 1");
  await manager.search(env, "query 2");
  await manager.search(env, "query 3");
  assert.deepEqual(used, ["key-one", "key-two", "key-three"]);
});

test("HTTP 429 on one key immediately fails over to another key", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const used = [];
  globalThis.fetch = async (_url, options) => {
    const key = JSON.parse(options.body).api_key;
    used.push(key);
    if (key === "key-one") {
      return jsonResponse({ detail: "rate limit exceeded" }, 429, { "Retry-After": "60" });
    }
    return jsonResponse({ results: [{ title: "ok", url: "https://example.com/ok", content: "ok", score: 1 }] });
  };

  const manager = createTavilyManager({ minIntervalMsPerKey: 0 });
  const result = await manager.search(env, "query");
  assert.equal(result.results.length, 1);
  assert.deepEqual(used, ["key-one", "key-two"]);
});

test("empty search result can be retried with another key when requested", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const used = [];
  globalThis.fetch = async (_url, options) => {
    const key = JSON.parse(options.body).api_key;
    used.push(key);
    if (key === "key-one") return jsonResponse({ results: [] });
    return jsonResponse({ results: [{ title: "found", url: "https://example.com/found", content: "proof", score: 0.8 }] });
  };

  const manager = createTavilyManager({ minIntervalMsPerKey: 0 });
  const result = await manager.search(env, "query", { retryEmptyResults: true });
  assert.equal(result.results.length, 1);
  assert.deepEqual(used, ["key-one", "key-two"]);
});
