const test = require('node:test');
const assert = require('assert');
const ZP = require('../app/js/core.js');
require('../adapters/softbox.js');
const A = ZP.sources().find(s => s.id === 'softbox');
const card = `<article class="moviebox col-6"><span class="genre an">Дорама / Онгоинг / 2026 / драма / комедия / Южная Корея / SBS</span>
<i class="fad fa-star ml-2"></i> <span class="u-small">4.5</span><h2 class="title m-0">Сигнал 2</h2>
<div class="original-title u-small">시그널 / Signal: Part 2</div><img src="data:x" data-src="/uploads/p.jpg">
<a href="https://softboxdorama.com/1065-signal-2.html">x</a><span class="badge badge-danger mb-1">Серия 8 из 8</span></article>`;
const li = (file, name) => `<li onclick="x" data-file="${file}" data-id="0">${name}</li>`;

test('list page', async () => {
  let asked;
  ZP.http.getText = async url => { asked = url; return card + '<a href="https://softboxdorama.com/doramy/page/3/">3</a>'; };
  const r = await A.latest(2, 'doramy');
  assert.strictEqual(asked, 'https://softboxdorama.com/doramy/page/2/');
  assert.strictEqual(r.hasMore, true);
  const i = r.items[0];
  assert.strictEqual(i.country, 'Южная Корея');
  assert.deepStrictEqual([i.id, i.title, i.originalTitle, i.year, i.genres, i.rating, i.category, i.seriesLabel, i.poster],
    ['1065-signal-2', 'Сигнал 2', 'Signal: Part 2', 2026, ['драма', 'комедия'], 4.5, 'doramy', 'Серия 8 из 8', 'https://softboxdorama.com/uploads/p.jpg']);
});
test('episodes: players of one episode become a choice, unknown hosts are dropped', async () => {
  ZP.http.getText = async () => '<div class="playlists-ajax"></div>';
  ZP.http.getJSON = async () => ({response: li('//vk.com/video_ext.php?oid=1&amp;amp;id=2', '2 серия') + li('//ok.ru/videoembed/3', '1 серия') +
    li('//my.mail.ru/video/embed/4', '2 серия') + li('//evil.example/x', '3 серия')});
  const eps = await A.episodes('531-x');
  assert.deepStrictEqual(eps.map(e => [e.number, e.voices.map(v => v.name)]), [[1, ['OK']], [2, ['VK', 'Mail.ru']]]);
  assert.strictEqual(eps[1].voices[0].embedUrl, 'https://vk.com/video_ext.php?oid=1&id=2');
});
test('kodik frame when there is no playlist, an explanation for the site-bound player', async () => {
  ZP.http.getText = async () => '<iframe class="x" src="//kodikdb.com/uv/1/2/720p"></iframe>';
  assert.strictEqual((await A.episodes('991-x'))[0].voices[0].embedUrl, 'https://kodikdb.com/uv/1/2/720p');
  ZP.http.getText = async () => '<ins class="vibixpl" data-id="1"></ins>';
  await assert.rejects(A.episodes('1065-x'), {code: 'PLAYER'});
});
