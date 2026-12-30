const test = require('node:test');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ZP = require('../app/js/core.js');
require('../adapters/lostfilms.js');
const A = ZP.sources().find(s => s.id === 'lostfilms');
const dir = path.join(__dirname, 'fixtures', 'lostfilms');
const skip = fs.existsSync(dir) ? false : 'нет сохранённых страниц';
const serve = name => { ZP.http.getText = async () => fs.readFileSync(path.join(dir, name + '.html'), 'utf8'); };

test('latest and search cards', {skip}, async () => {
  serve('home');
  const r = await A.latest(1);
  assert.ok(r.items.length > 5 && r.hasMore);
  assert.ok(r.items.every(i => i.title && i.poster.startsWith('https://') && i.category === 'serial'));
  serve('search');
  assert.ok((await A.search('дом')).length > 0);
});
test('season, voice from Перевод, embed per episode', {skip}, async () => {
  serve('serial');
  const d = await A.details('x'), e = await A.episodes('x');
  assert.strictEqual(d.title, 'Король гольфа');
  assert.ok(d.genres.includes('комедия') && d.description);
  assert.ok(e.length >= 9);
  assert.deepStrictEqual([e[2].season, e[2].number], [2, 3]);
  assert.strictEqual(e[2].voices[0].name, 'Многоголосый');
  assert.ok(e[2].voices[0].embedUrl.includes('episode=3') && e[2].voices[0].embedUrl.startsWith('https://'));
});
test('missing player gives no episodes', async () => {
  ZP.http.getText = async () => '<h1>x</h1>';
  assert.deepStrictEqual(await A.episodes('x'), []);
});

test('a trailer in place of the player is not an episode', async () => {
  ZP.http.getText = async () => '<div class="playerCode"><iframe src="https://www.youtube.com/embed/x"></iframe></div>';
  await assert.rejects(ZP.sources().find(s => s.id === 'lostfilms').episodes('1-x'), {code: 'TRAILER'});
});
