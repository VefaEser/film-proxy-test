import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchMDBListMovie } from '../mdblist.js';

test('MDBList reviews are locally qualified, deduplicated and counted before UI exposure', async () => {
  const original = globalThis.fetch;
  const strong = 'A carefully observed and thoughtful film review that discusses the performances, visual composition, pacing, character development, and emotional impact with enough specific detail to be useful to another viewer.';
  const weak = 'Good movie';
  globalThis.fetch = async () => new Response(JSON.stringify({
    reviews: [
      { id: 'good-1', author: 'A', text: strong },
      { id: 'weak-1', author: 'B', text: weak },
      { id: 'duplicate-1', author: 'C', text: strong },
      { id: 'empty-1', author: 'D', text: 'the the the the the the the the the the the the the the the the the the the the the' }
    ]
  }), { status: 200, headers: { 'content-type': 'application/json' } });
  try {
    const result = await fetchMDBListMovie({ MDBL_API_KEY_1: 'review-quality-test-key' }, 'tt9876543');
    assert.equal(result.reviews.length, 1);
    assert.equal(result.reviews[0].id, 'good-1');
    assert.deepEqual(result.review_quality, { received: 4, accepted: 1, rejected: 3 });
  } finally { globalThis.fetch = original; }
});
