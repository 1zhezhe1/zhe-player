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
    assert.strictEqual(i.category, {series: 'serial', films: 'film', cartoons: 'cartoon', anime: 'anime'}[i.id.split('/')[0]]);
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
});

const frame = src => '<div class="tabs-b video-box">\n<iframe src="' + src + '"></iframe></div>';
const poster = (season, count) => '<div class="fimg img-wide"><div class="short-label short-label-level-1"><span>' + season +
  '</span></div><div class="short-label short-label-level-2"><span>' + count + '</span></div></div><h1>x</h1>';
const embed = 'https://apihdrezka.insertunit.ws/embed/kp/1';
const page = html => { ZP.http.getText = async () => html; };

test('series: episodes of the latest season, number goes into the player address', async () => {
  page(poster('2 сезон', '3 серия') + frame(embed) + frame('https://b.example/?token=x'));
  const e = await A.episodes('series/1-x.html');
  assert.deepStrictEqual(e.map(x => [x.id, x.season, x.number]), [['1', 2, 1], ['2', 2, 2], ['3', 2, 3]]);
  assert.strictEqual(e[2].voices[0].embedUrl, embed + '?season=2&episode=3');
});
test('film: one episode; other players are not used', async () => {
  page('<h1>x</h1>' + frame(embed));
  const e = await A.episodes('films/1-x.html');
  assert.deepStrictEqual([e.length, e[0].name, e[0].voices[0].embedUrl], [1, 'Фильм', embed]);
  page(frame('https://ashdi.vip/serial/1') + frame('https://b.example/?token=x'));
  assert.deepStrictEqual(await A.episodes('films/1-x.html'), []);
});
test('each section has its own listing and category', async () => {
  const asked = [];
  ZP.http.getText = async url => { asked.push(url); return '<div class="short-item w"><a class="short-img img-fit" href="https://Rezka.fm/anime/209-naruto-2002.html"><img src="/a.jpg" /></a><div class="th-title">Наруто</div></div>'; };
  const r = await A.latest(2, 'anime');
  assert.deepStrictEqual(asked, ['https://rezka.fm/anime/page/2/']);
  assert.deepStrictEqual([r.items[0].category, r.items[0].poster], ['anime', 'https://rezka.fm/a.jpg']);
});
