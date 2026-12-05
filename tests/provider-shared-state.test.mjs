import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { tmdb, omdb } from '../sources.js';
// Separate module instance simulates an independent Vercel isolate with empty process memory.
const vercelInstanceB = await import('../sources.js?vercel-instance-b');

const migration = await readFile(resolve(import.meta.dirname, '../migrations/0057_provider_key_usage.sql'), 'utf8');
function sharedDB(db) {
  return {
    prepare(sql) {
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        async run() {
          const stmt = db.prepare(sql);
          const result = stmt.run(...args);
          return { meta: { changes: Number(result.changes || 0) } };
        },
        async first() { return db.prepare(sql).get(...args) || null; },
        async all() { return { results: db.prepare(sql).all(...args) }; }
      };
    }
  };
}

test('TMDB usage reservations are shared between separate Vercel-like instances', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(migration);
  const envA = { DB: sharedDB(db), TMDB_API_KEY: 'shared-tmdb-a', TMDB_API_KEY_2: 'shared-tmdb-b' };
  const envB = { DB: sharedDB(db), TMDB_API_KEY: 'shared-tmdb-a', TMDB_API_KEY_2: 'shared-tmdb-b' };
  const originalFetch = globalThis.fetch;
  const used = [];
  globalThis.fetch = async url => { used.push(new URL(url).searchParams.get('api_key')); return new Response('{"id":42}', { status: 200 }); };
  try {
    await tmdb(envA, '/movie/42');
    await vercelInstanceB.tmdb(envB, '/movie/43');
    const rows = db.prepare('SELECT key_index, minute_count, day_count FROM provider_key_usage WHERE provider=? ORDER BY key_index').all('tmdb');
    assert.equal(rows.reduce((sum, row) => sum + row.minute_count, 0), 2);
    assert.equal(rows.reduce((sum, row) => sum + row.day_count, 0), 2);
    assert.equal(used.length, 2);
    assert.notEqual(used[0], used[1], 'shared rotation cursor should distribute calls across keys from separate instances');
  } finally { globalThis.fetch = originalFetch; db.close(); }
});

test('OMDb cooldown is persisted and respected by another instance', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(migration);
  const envA = { DB: sharedDB(db), OMDB_API_KEY: 'shared-omdb-a', OMDB_API_KEY_2: 'shared-omdb-b' };
  const envB = { DB: sharedDB(db), OMDB_API_KEY: 'shared-omdb-a', OMDB_API_KEY_2: 'shared-omdb-b' };
  const originalFetch = globalThis.fetch;
  const used = [];
  globalThis.fetch = async url => {
    const key = new URL(url).searchParams.get('apikey'); used.push(key);
    if (key === 'shared-omdb-a') return new Response('{}', { status: 429, headers: { 'Retry-After': '120' } });
    return new Response('{"Response":"True","imdbID":"tt0000042"}', { status: 200 });
  };
  try {
    await omdb(envA, { i: 'tt0000042' });
    const row = db.prepare('SELECT cooldown_until FROM provider_key_usage WHERE provider=? AND key_index=1').get('omdb');
    assert.ok(row.cooldown_until >= Math.floor(Date.now() / 1000) + 115);
    await vercelInstanceB.omdb(envB, { i: 'tt0000043' });
    assert.equal(used.filter(key => key === 'shared-omdb-a').length, 1);
  } finally { globalThis.fetch = originalFetch; db.close(); }
});
