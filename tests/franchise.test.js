const test = require('node:test');
const assert = require('assert');
require('../app/js/store.js');
require('../app/js/catalog.js');
const ZP = require('../app/js/franchise.js');

test('parts of one franchise share a base title', () => {
  const same = ['Клинок (второй сезон)', 'Клинок: Поезд', 'Клинок ОВА-1', 'Клинок (фильм первый)', 'Клинок 2 сезон', 'Клинок 3'];
  assert.deepStrictEqual(same.map(ZP.franchiseBase), same.map(() => 'Клинок'));
  assert.deepStrictEqual(same.map(title => ZP.partLabel({title, category: 'anime'})), ['2 сезон', 'Поезд', 'ОВА 1', 'Фильм 1', '2 сезон', '3 сезон']);
  assert.strictEqual(ZP.franchiseBase('Ранма 1/2'), 'Ранма 1/2');
});
test('search keeps only parts of the franchise, merged across sources', async () => {
  const part = (id, title, year) => ({id, title, year, genres: [], category: 'anime'});
  const a = {id: 'a', search: async () => [part('2', 'Клинок (второй сезон)', 2021), part('1', 'Клинок', 2019), part('9', 'Клинок и магия', 2020)]};
  const b = {id: 'b', search: async () => [part('x', 'Клинок', 2019), part('y', 'Клинок 2', 2021)]};
  const c = {id: 'c', search: async () => { throw new Error('нет сети'); }};
  const parts = await ZP.findFranchise({sourceId: 'a', title: 'Клинок'}, [a, b, c]);
  assert.deepStrictEqual(parts.map(p => [p.id, p.sources.length]), [['1', 2], ['2', 2]]);
  const one = {id: 'd', search: async () => [part('z', 'Клинок', 2019)]};
  assert.deepStrictEqual(await ZP.findFranchise({sourceId: 'd', title: 'Клинок'}, [one]), []);
});
test('time until the next episode', () => {
  const now = new Date(2026, 11, 30, 12, 0).getTime();
  assert.strictEqual(ZP.countdown({nextAt: now + 165 * 3600000, nextNumber: 6}, now), '6 серия выйдет через 6 д 21 ч');
  assert.strictEqual(ZP.countdown({nextAt: new Date(2027, 0, 4).getTime(), nextDateOnly: true}, now), 'Следующая серия выйдет через 5 д');
  assert.strictEqual(ZP.countdown({nextAt: now - 1}, now), '');
  assert.strictEqual(ZP.countdown({}, now), '');
});
test('season caption and episode page labels', () => {
  assert.deepStrictEqual([ZP.seasonOf('Клинок (второй сезон)'), ZP.seasonOf('Клинок'), ZP.seasonOf('Клинок', 3)], ['2 сезон', '', '3 сезон']);
  const eps = Array.from({length: 56}, (_, i) => ({number: i + 1, season: null}));
  assert.deepStrictEqual([ZP.pageLabel(eps, 0, 50), ZP.pageLabel(eps, 1, 50)], ['1–50', '51–56']);
});
