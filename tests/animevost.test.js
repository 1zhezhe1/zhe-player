const test = require('node:test');
const assert = require('assert');
const ZP = require('../app/js/core.js');
require('../adapters/animevost.js');
const A = ZP.sources().find(s => s.id === 'animevost');
const fx = n => require(`./fixtures/animevost/${n}.json`);
const raw = o => Object.assign({id: 1, title: 'А', description: '', genre: '', year: '2026', rating: 0, votes: 0, type: 'ТВ'}, o);
const one = async o => { ZP.http.postForm = async () => ({data: [raw(o)]}); return (await A.search('x'))[0]; };

test('real latest page maps to items', async () => {
  ZP.http.getJSON = async () => fx('last');
  const r = await A.latest(1);
  assert.strictEqual(r.items.length, 3);
  assert.ok(r.items[0].title && r.items[0].poster && r.items[0].category === 'anime');
  assert.strictEqual(r.hasMore, true);
});
test('hasMore', async () => {
  ZP.http.getJSON = async () => ({state: {count: 41}, data: [raw({})]});
  assert.strictEqual((await A.latest(1)).hasMore, true);
  assert.strictEqual((await A.latest(2)).hasMore, false);
});
test('title splits and odd titles', async () => {
  let i = await one({title: 'А / B [1-26 из 46]'});
  assert.deepStrictEqual([i.title, i.originalTitle, i.seriesLabel], ['А', 'B', '1-26 из 46']);
  i = await one({title: 'Просто название'});
  assert.deepStrictEqual([i.originalTitle, i.seriesLabel], ['', '']);
  i = await one({title: 'А [1 из 1] [OVA]'});
  assert.deepStrictEqual([i.title, i.seriesLabel], ['А', '1 из 1']);
});
test('description plain, genres, zero votes', async () => {
  const i = await one({description: 'a<br/>b <b>c</b>', genre: 'Фэнтези, комедия'});
  assert.ok(!i.description.includes('<'));
  assert.deepStrictEqual(i.genres, ['фэнтези', 'комедия']);
  assert.strictEqual(i.rating, null);
  assert.strictEqual((await one({rating: 14, votes: 3})).rating, 4.7);
});
test('episodes sorted; unnumbered keep order', async () => {
  const ep = name => ({name, std: 's', hd: 'h'});
  ZP.http.postForm = async () => [ep('10 серия'), ep('2 серия')];
  assert.deepStrictEqual((await A.episodes(1)).map(e => e.number), [2, 10]);
  ZP.http.postForm = async () => [ep('OVA'), ep('Фильм')];
  const r = await A.episodes(1);
  assert.deepStrictEqual(r.map(e => e.name), ['OVA', 'Фильм']);
  assert.strictEqual(r[0].number, null);
  assert.deepStrictEqual(r[0].voices[0].streams.map(s => s.quality), ['720p', '480p']);
});
