const test = require('node:test');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ZP = require('../app/js/core.js');
require('../adapters/rezka.js');
const A = ZP.sources().find(s => s.id === 'rezka');
const dir = path.join(__dirname, 'fixtures', 'rezka');
const skip = fs.existsSync(dir) ? false : 'нет сохранённых страниц';
const serve = name => { ZP.http.getText = async () => fs.readFileSync(path.join(dir, name + '.html'), 'utf8'); };

test('home: cards parsed, category matches each id prefix', {skip}, async () => {
  // домашняя страница вперемешку: раздельные листинги /series/, /films/ не сохранялись
  serve('home');
  const r = await A.latest(1, 'serial');
  assert.ok(r.items.length > 5);
  r.items.forEach(i => {
    assert.ok(i.title && i.poster && i.year > 1900);
    assert.strictEqual(i.category, i.id.indexOf('series/') === 0 ? 'serial' : 'film');
  });
});
test('search is empty: robots.txt disallows do=search', async () => {
  assert.deepStrictEqual(await A.search('x'), []);
});
test('film details and single-episode player', {skip}, async () => {
  serve('film');
  const d = await A.details('films/5315-chudo-judo-2026.html');
  assert.strictEqual(d.title, 'Чудо-Юдо');
  assert.strictEqual(d.year, 2026);
  assert.ok(d.genres.includes('фильмы') && d.description && d.poster);
  const e = await A.episodes('films/5315-chudo-judo-2026.html');
  assert.strictEqual(e.length, 1);
  assert.strictEqual(e[0].number, 1);
  // сохранённая страница переписывает адрес iframe на локальный файл; на живом сайте там настоящий адрес плеера
  assert.ok(e[0].voices.length >= 1 && e[0].voices[0].embedUrl);
});
test('series: whole-season single embed', {skip}, async () => {
  serve('serial');
  const e = await A.episodes('series/5270-derzkaja-2026.html');
  assert.strictEqual(e[0].number, null);
  assert.strictEqual(e[0].name, 'Выбор серий в плеере');
});
test('missing player gives no episodes', async () => {
  ZP.http.getText = async () => '<h1>x</h1>';
  assert.deepStrictEqual(await A.episodes('films/1-x.html'), []);
});
test('live site writes its domain as Rezka.fm', async () => {
  ZP.http.getText = async () => '<div class="short-item w"><a class="short-img img-fit" href="https://Rezka.fm/films/5315-chudo-judo-2026.html"><img src="/a.jpg" /></a><div class="th-title">Чудо-Юдо</div></div>';
  const r = await A.latest(1, 'serial');
  assert.strictEqual(r.items[0].id, 'films/5315-chudo-judo-2026.html');
  assert.strictEqual(r.items[0].poster, 'https://rezka.fm/a.jpg');
});
test('only the first player: the second one carries tokens', async () => {
  const tab = src => '<div class="tabs-b video-box">\n<iframe src="' + src + '"></iframe></div>';
  ZP.http.getText = async () => tab('https://a.example/embed/kp/1') + tab('https://b.example/?token=x');
  const e = await A.episodes('films/1-x.html');
  assert.deepStrictEqual(e[0].voices.map(v => v.embedUrl), ['https://a.example/embed/kp/1']);
});
