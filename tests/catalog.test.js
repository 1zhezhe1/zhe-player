const test = require('node:test');
const assert = require('assert');
const ZP = require('../app/js/core.js');
require('../app/js/store.js');
require('../app/js/catalog.js');
const mem = () => { const m = {}; return {getItem: k => k in m ? m[k] : null, setItem: (k, v) => { m[k] = String(v); }}; };
const it = o => Object.assign({id: '1', title: 'A', originalTitle: '', year: 2021, type: 'ТВ', genres: ['a', 'b'], votes: 0, rating: null}, o);
const none = new Set(), f = o => Object.assign({genres: [], year: '', type: '', sort: ''}, o);

test('filters', () => {
  const list = [it({id: '1'}), it({id: '2', genres: ['a'], year: 2030}), it({id: '3', sourceId: 's'})];
  assert.deepStrictEqual(ZP.applyFilters(list, f({genres: ['a', 'b']}), none).map(i => i.id), ['1', '3']);
  assert.deepStrictEqual(ZP.applyFilters(list, f({year: '2020–2023'}), none).map(i => i.id), ['1', '3']);
  assert.deepStrictEqual(ZP.applyFilters(list, f(), new Set(['s:3'])).map(i => i.id), ['1', '2']);
  const r = ZP.applyFilters([it({id: 'one', ratingSum: 5, votes: 1}), it({id: 'many', ratingSum: 2400, votes: 500})], f({sort: 'rating'}), none);
  assert.strictEqual(r[0].id, 'many');
});
test('catalog keeps loaded pages on error and resumes; no description', async () => {
  let broken = true;
  const adapter = {id: 's', latest: async p => { if (p === 3 && broken) throw new Error('net'); return {items: [it({id: 'p' + p, description: 'd'})], hasMore: p < 4}; }};
  const c = ZP.createCatalog(adapter, mem());
  await assert.rejects(c.loadAll());
  assert.deepStrictEqual([c.items().length, c.done()], [2, false]);
  broken = false;
  await c.loadAll();
  assert.deepStrictEqual([c.items().length, c.done(), 'description' in c.items()[0], c.items()[0].sourceId], [4, true, false, 's']);
});
test('refresh adds new items to the front', async () => {
  let ids = ['b', 'a'];
  const storage = mem(), adapter = {id: 's', latest: async () => ({items: ids.map(id => it({id})), hasMore: false})};
  let now = 0;
  await ZP.createCatalog(adapter, storage, () => now).loadAll();
  ids = ['c', 'b', 'a']; now = 25 * 3600 * 1000;
  const c = ZP.createCatalog(adapter, storage, () => now);
  await c.refresh();
  assert.deepStrictEqual(c.items().map(i => i.id), ['c', 'b', 'a']);
});
test('merge: default first, one card, missing in default, other year separate', () => {
  const a = [it({id: 'a1', title: 'Один'}), it({id: 'a2', title: 'Только A'})];
  const b = [it({id: 'b1', title: 'ОДИН!', genres: ['c']}), it({id: 'b2', title: 'Один', year: 1999})];
  const r = ZP.mergeSources([{sourceId: 'a', items: a}, {sourceId: 'b', items: b}], 'b');
  const one = r.find(i => i.sources.length === 2);
  assert.strictEqual(one.id, 'b1');
  assert.deepStrictEqual(one.sources.map(s => s.sourceId), ['b', 'a']);
  assert.ok(one.genres.includes('a') && one.genres.includes('c'));
  assert.strictEqual(r.length, 3);
  assert.strictEqual(r.find(i => i.title === 'Только A').sourceId, 'a');
});
test('merge tolerates a failed (empty) source', () => {
  assert.strictEqual(ZP.mergeSources([{sourceId: 'a', items: []}, {sourceId: 'b', items: [it()]}], 'a').length, 1);
});
test('a dorama is found in the description catalog by name and year', async () => {
  require('../app/js/franchise.js');
  const db = {search: async q => q === 'Сигнал' || q === 'Два ума' ? [{id: 'tv-1', title: q, year: q === 'Сигнал' ? 2016 : 2023}] : []};
  assert.strictEqual((await ZP.findInfo({title: 'Два ума', year: 2022}, db)).id, 'tv-1');
  assert.strictEqual((await ZP.findInfo({title: 'Сигнал 2', year: 2026}, db)).id, 'tv-1');
  assert.strictEqual(await ZP.findInfo({title: 'Сигнал', year: 2026}, db), null);
  const western = {search: async () => [{id: 'movie-1', title: 'Сделка', year: 2022, category: 'film'}]};
  assert.strictEqual(await ZP.findInfo({title: 'Сделка', year: 2022}, western), null);
});
