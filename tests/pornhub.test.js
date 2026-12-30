const test = require('node:test');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ZP = require('../app/js/core.js');
require('../app/js/store.js');
require('../adapters/pornhub.js');
const A = ZP.sources().find(s => s.id === 'pornhub');
const file = path.join(__dirname, 'fixtures', 'pornhub', 'search.json');
const skip = fs.existsSync(file) ? false : 'нет сохранённого ответа';
const serve = () => { ZP.http.getJSON = async () => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); };

test('item from search response, category adult', {skip}, async () => {
  serve();
  const r = await A.latest(1);
  assert.strictEqual(r.items.length, 30);
  assert.ok(r.hasMore);
  const i = r.items[0];
  assert.ok(i.id && i.title && i.poster.startsWith('https://') && i.year > 2000);
  assert.ok(i.rating >= 0 && i.rating <= 5);
  assert.ok(i.genres.length && i.genres.every(g => typeof g === 'string'));
  assert.ok(r.items.every(x => x.category === 'adult'));
  assert.strictEqual((await A.search('x')).length, 30);
});
test('embed url from video id, without requests', async () => {
  ZP.http.getJSON = async () => { throw new Error('не должно быть запроса'); };
  const e = await A.episodes('68d4b0a2cf04a');
  assert.strictEqual(e.length, 1);
  assert.strictEqual(e[0].voices[0].embedUrl, 'https://www.pornhub.com/embed/68d4b0a2cf04a');
  assert.strictEqual(e[0].voices[0].streams, null);
});
test('hidden when adult is off', () => {
  const s = ZP.createStore({getItem: () => null, setItem: () => {}});
  assert.deepStrictEqual(s.activeSources([A]), []);
  s.toggleAdult('8613');
  assert.deepStrictEqual(s.activeSources([A]), [A]);
});
