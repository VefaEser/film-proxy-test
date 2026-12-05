import test from 'node:test';
import assert from 'node:assert/strict';
import { omdb, tmdb, getKeyHealth } from '../sources.js';

const originalFetch = globalThis.fetch;
const testCursors = new Map();
const testDB = { prepare(sql) { let args = []; return { bind(...values) { args = values; return this; }, async run() { return { meta: { changes: 1 } }; }, async first() { const provider = args[0]; const count = Number(args[1] || 1); const next = ((testCursors.get(provider) || 0) % count) + 1; testCursors.set(provider, next); return { last_index: next }; } }; } };
function jsonResponse(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers });
}

test.afterEach(() => { globalThis.fetch = originalFetch; });

test('TMDB retries a transient server failure with the next configured key', async () => {
  const used = [];
  globalThis.fetch = async (url) => {
    const parsed = new URL(url);
    used.push(parsed.searchParams.get('api_key'));
    return used.length === 1 ? jsonResponse({ error: 'temporary' }, 503) : jsonResponse({ id: 42 });
  };
  const result = await tmdb({ DB: testDB, TMDB_API_KEY: 'tmdb-a-rotation-test', TMDB_API_KEY_2: 'tmdb-b-rotation-test' }, '/movie/42');
  assert.equal(result.id, 42);
  assert.deepEqual(used, ['tmdb-a-rotation-test', 'tmdb-b-rotation-test']);
  assert.equal(getKeyHealth().tmdb.dead, 1);
});

test('OMDb rotates after a key-specific 401 and succeeds with the next key', async () => {
  const used = [];
  globalThis.fetch = async (url) => {
    const parsed = new URL(url);
    used.push(parsed.searchParams.get('apikey'));
    return used.length === 1 ? jsonResponse({ error: 'unauthorized' }, 401) : jsonResponse({ Response: 'True', imdbID: 'tt0000042' });
  };
  const result = await omdb({ DB: testDB, OMDB_API_KEY: 'omdb-a-rotation-test', OMDB_API_KEY_2: 'omdb-b-rotation-test' }, { i: 'tt0000042' });
  assert.equal(result.imdbID, 'tt0000042');
  assert.deepEqual(used, ['omdb-a-rotation-test', 'omdb-b-rotation-test']);
  assert.equal(getKeyHealth().omdb.dead, 1);
});

test('OMDb does not spend other keys on a normal no-result response', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return jsonResponse({ Response: 'False', Error: 'Movie not found!' });
  };
  await assert.rejects(
    omdb({ DB: testDB, OMDB_API_KEY: 'omdb-no-result-a', OMDB_API_KEY_2: 'omdb-no-result-b' }, { t: 'No Such Film' }),
    /Movie not found/
  );
  assert.equal(calls, 1);
});
