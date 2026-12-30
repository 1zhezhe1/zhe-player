const test = require('node:test');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ZP = require('../app/js/core.js');
require('../adapters/doramaland.js');
const A = ZP.sources().find(s => s.id === 'doramaland');
const dir = path.join(__dirname, 'fixtures', 'doramaland');
const skip = fs.existsSync(dir) ? false : 'нет сохранённых страниц';
const read = name => fs.readFileSync(path.join(dir, name + '.html'), 'utf8');
const serve = name => { ZP.http.getText = async () => read(name); };

test('catalog and search cards', {skip}, async () => {
  serve('catalog');
  const r = await A.latest(1, 'doramy');
  assert.strictEqual(r.items.length, 20);
  assert.ok(r.items.every(i => i.id && i.title && i.poster.startsWith('https://dorama.land/storage/') && i.category === 'doramy'));
  assert.deepStrictEqual(await A.latest(2, 'doramy'), {items: [], hasMore: false});
  serve('search');
  const s = await A.search('любовь');
  assert.strictEqual(s.length, 20);
  assert.ok(s[0].title && s[0].originalTitle && s[0].genres.length && s[0].rating <= 5);
});
test('details of a series and a film', {skip}, async () => {
  serve('serial');
  const d = await A.details('solnce-skvoz-dozhd');
  assert.strictEqual(d.title, 'Солнце сквозь дождь');
  assert.deepStrictEqual([d.year, d.category, d.seriesLabel, d.rating], [2026, 'doramy', '24 серия', 4.8]);
  assert.ok(d.description && d.originalTitle && d.genres.includes('драма') && d.poster.startsWith('https://'));
  serve('film');
  const f = await A.details('tozhe-2022-a');
  assert.deepStrictEqual([f.title, f.category, f.year], ['Тоже', 'film', 2022]);
});
test('episodes: player address is loaded when the episode is opened', {skip}, async () => {
  serve('serial');
  const e = await A.episodes('solnce-skvoz-dozhd');
  assert.strictEqual(e.length, 24);
  assert.deepStrictEqual([e[0].number, e[23].number], [1, 24]);
  assert.strictEqual(e[23].voices[0].embedUrl, null);
  const asked = [];
  ZP.http.getText = async url => { asked.push(url); return read('episode'); };
  const voices = await e[23].resolve();
  assert.deepStrictEqual(asked, ['https://dorama.land/solnce-skvoz-dozhd-24-seriya']);
  assert.deepStrictEqual(voices.map(v => v.id), e[23].voices.map(v => v.id));
  assert.ok(voices.every(v => v.embedUrl.startsWith('https://a.jaswish.com/') && !v.embedUrl.includes('&amp;')));
});
test('film has one episode; page without player gives none', {skip}, async () => {
  serve('film');
  const e = await A.episodes('tozhe-2022-a');
  assert.strictEqual(e.length, 1);
  assert.ok(e[0].voices[0].embedUrl);
  ZP.http.getText = async () => '<h1>x</h1>';
  assert.deepStrictEqual(await A.episodes('x'), []);
});
