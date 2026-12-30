const test = require('node:test');
const assert = require('assert');
const ZP = require('../app/js/core.js');
ZP.TMDB_KEY = 'test';
require('../adapters/tmdb.js');
const A = ZP.sources().find(s => s.id === 'tmdb');
const asked = [];
const serve = fn => { asked.length = 0; ZP.http.getJSON = async url => { asked.push(url); return fn(new URL(url)); }; };

test('sections: dorama, serial, anime and cartoon are told apart', async () => {
  serve(() => ({total_pages: 2, results: [
    {id: 1, name: 'Корейский', first_air_date: '2025-01-02', genre_ids: [18], origin_country: ['KR'], vote_average: 8},
    {id: 2, name: 'Американский', first_air_date: '2025-01-02', genre_ids: [18], origin_country: ['US']}]}));
  const d = await A.latest(1, 'doramy');
  assert.deepStrictEqual(d.items.map(i => [i.id, i.year, i.rating, i.genres]), [['tv-1', 2025, 4, ['драма']]]);
  assert.strictEqual(d.hasMore, true);
  assert.deepStrictEqual((await A.latest(1, 'serial')).items.map(i => i.id), ['tv-2']);
  serve(() => ({total_pages: 1, results: [{id: 3, name: 'А', title: 'А', genre_ids: [16], original_language: 'ja'}]}));
  assert.strictEqual((await A.latest(1, 'anime')).items.length, 2);
  assert.strictEqual((await A.latest(1, 'cartoon')).items.length, 0);
});
test('filters are sent to the server', async () => {
  serve(() => ({total_pages: 1, results: []}));
  await A.browse({genres: ['комедия'], year: '2024', type: '', sort: 'rating'}, 1, 'film');
  const q = new URL(asked[0]).searchParams;
  assert.deepStrictEqual([q.get('with_genres'), q.get('primary_release_date.gte'), q.get('primary_release_date.lte'), q.get('sort_by'), q.get('include_adult')],
    ['35', '2024-01-01', '2024-12-31', 'vote_average.desc', 'false']);
});
test('newest first', async () => {
  serve(u => ({total_pages: 1, results: u.pathname.endsWith('/tv') ? [{id: 1, name: 'Старый', first_air_date: '2001-01-01', genre_ids: [16]}]
    : [{id: 2, title: 'Новый', release_date: '2026-05-05', genre_ids: [16]}]}));
  assert.deepStrictEqual((await A.latest(1, 'cartoon')).items.map(i => i.title), ['Новый', 'Старый']);
  assert.strictEqual(new URL(asked[1]).searchParams.get('sort_by'), 'primary_release_date.desc');
});
test('the catalog of descriptions goes after video sources', () => {
  require('../app/js/store.js'); require('../app/js/catalog.js');
  const it = (id, title) => ({id, title, year: 2026, genres: []});
  const lists = [{sourceId: 'tmdb', info: true, items: [it('t1', 'Только TMDB'), it('t2', 'Общий')]}, {sourceId: 'v', items: [it('1', 'Новинка'), it('2', 'Общий')]}];
  const out = ZP.mergeSources(lists, 'v');
  assert.deepStrictEqual(out.map(i => i.title), ['Новинка', 'Общий', 'Только TMDB']);
  assert.deepStrictEqual(out[1].sources.map(s => s.sourceId), ['v', 'tmdb']);
});
test('details: cast, trailer, age, next episode, other titles', async () => {
  serve(() => ({id: 5, name: 'Сериал', original_name: 'Show', first_air_date: '2024-03-01', genres: [{id: 18}], origin_country: ['KR'],
    alternative_titles: {results: [{title: 'Other name'}]}, aggregate_credits: {cast: [{id: 9, name: 'Актёр', roles: [{character: 'Герой'}]}]},
    videos: {results: [{site: 'YouTube', type: 'Trailer', key: 'abc'}]}, content_ratings: {results: [{iso_3166_1: 'RU', rating: '16+'}]},
    next_episode_to_air: {season_number: 1, episode_number: 3, air_date: '2027-01-05'}}));
  const d = await A.details('tv-5');
  assert.deepStrictEqual([d.title, d.category, d.age, d.trailer, d.nextEpisode, d.altTitles[0], d.cast[0].name + ' ' + d.cast[0].role],
    ['Сериал', 'doramy', '16+', 'https://www.youtube.com/embed/abc', '1 сезон 3 серия — 05.01.2027', 'Other name', 'Актёр Герой']);
});
test('a title is found in video sources by another name', async () => {
  require('../app/js/store.js'); require('../app/js/playback.js');
  const source = {id: 's', search: async q => q === 'Show' ? [{id: '7', title: 'Other name', year: 2024}] : []};
  const found = await ZP.findSources({sourceId: 'tmdb', title: 'Сериал', originalTitle: 'Show', year: 2024, altTitles: ['Other name']}, [source]);
  assert.deepStrictEqual(found, [{sourceId: 's', id: '7'}]);
});
test('the default source keeps its own order, others follow', () => {
  require('../app/js/store.js'); require('../app/js/catalog.js');
  const it = id => ({id, title: id, year: 2026, genres: []});
  const out = ZP.mergeSources([{sourceId: 'b', items: [it('b1')]}, {sourceId: 'a', items: [it('a1'), it('a2')]}], 'a');
  assert.deepStrictEqual(out.map(i => i.id), ['a1', 'a2', 'b1']);
});
