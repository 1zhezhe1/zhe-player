const test = require('node:test');
const assert = require('assert');
const ZP = require('../app/js/core.js');
require('../adapters/anilibria.js');
const A = ZP.sources().find(s => s.id === 'anilibria');
const fx = n => require(`./fixtures/anilibria/${n}.json`);

test('real catalog and release map', async () => {
  ZP.http.getJSON = async () => fx('catalog');
  const r = await A.latest(1);
  assert.strictEqual(r.items.length, 3);
  assert.ok(r.items[0].poster.startsWith('https://anilibria.top/') && r.items[0].genres.length);
  ZP.http.getJSON = async () => fx('release');
  const e = await A.episodes(r.items[0].id);
  assert.strictEqual(e[0].number, 1);
  assert.ok(e[0].voices[0].streams[0].url.includes('.m3u8'));
});
test('streams best first, null skipped, opening stop', async () => {
  ZP.http.getJSON = async () => ({episodes: [{ordinal: 1, hls_480: 'a', hls_720: null, hls_1080: 'c', opening: {start: 1, stop: 5}, ending: {start: null, stop: null}}]});
  const e = (await A.episodes(1))[0];
  assert.deepStrictEqual(e.voices[0].streams.map(s => s.quality), ['1080p', '480p']);
  assert.deepStrictEqual(e.skip, {opening: {start: 1, end: 5}, ending: null});
});
test('blocked flags and R18_PLUS stays anime', async () => {
  ZP.http.getJSON = async () => ({data: [{id: 1, name: {main: 'а'}, is_blocked_by_geo: true, age_rating: {value: 'R18_PLUS'}}], meta: {pagination: {total_pages: 1}}});
  const i = (await A.latest(1)).items[0];
  assert.deepStrictEqual([i.blocked, i.category], [true, 'anime']);
});
test('search results carry genres', async () => {
  ZP.http.getJSON = async url => url.includes('/search/') ? fx('search') : fx('release');
  const r = await A.search('звезд');
  assert.ok(r.length && r.every(i => i.genres.length));
});
test('browse builds f[genres] ids from names', async () => {
  const urls = [];
  ZP.http.getJSON = async url => { urls.push(url); return url.includes('references/genres') ? [{id: 7, name: 'Фэнтези'}, {id: 9, name: 'Драма'}] : {data: [], meta: {pagination: {total_pages: 1}}}; };
  await A.browse({genres: ['фэнтези', 'драма'], year: '2020–2023', sort: 'rating'}, 2);
  const u = decodeURIComponent(urls[urls.length - 1]);
  assert.ok(u.includes('f[genres]=7,9') && u.includes('f[years][from_year]=2020') && u.includes('f[years][to_year]=2023') && u.includes('f[sorting]=RATING_DESC') && u.includes('page=2'), u);
});
