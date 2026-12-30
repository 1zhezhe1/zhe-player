const test = require('node:test');
const assert = require('assert');
const ZP = require('../app/js/core.js');
require('../app/js/store.js');
const mem = () => { const m = {}; return {m, getItem: k => k in m ? m[k] : null, setItem: (k, v) => { m[k] = String(v); }}; };
const item = o => Object.assign({sourceId: 'a', id: '1', title: 'Тайтл', originalTitle: 'Title', year: 2020, genres: [], category: 'anime', seriesLabel: '1'}, o);
const ep = (n, o) => Object.assign({id: String(n), number: n, season: null, name: n + ' серия'}, o);

test('fav combines, others exclusive', () => {
  const s = ZP.createStore(mem()), i = item();
  s.toggle(i, 'fav'); s.toggle(i, 'watching'); s.toggle(i, 'done');
  assert.deepStrictEqual(['fav', 'watching', 'done'].map(l => s.has('a:1', l)), [true, false, true]);
});
test('progress survives reload, t<5 ignored, resumeAt', () => {
  const m = mem(), s = ZP.createStore(m), i = item();
  s.saveProgress(i, ep(1), 3, 100);
  assert.strictEqual(s.progress('a:1', '1'), null);
  s.saveProgress(i, ep(1), 40, 100);
  assert.deepStrictEqual(ZP.createStore(m).progress('a:1', '1'), {t: 40, pct: 40});
  assert.strictEqual(ZP.resumeAt({t: 100, pct: 96}), 0);
  assert.strictEqual(ZP.resumeAt({t: 40, pct: 40}), 40);
  assert.strictEqual(ZP.resumeAt(null), 0);
});
test('progress shared between sources; other year not merged; seasons differ', () => {
  const s = ZP.createStore(mem());
  s.saveProgress(item(), ep(2), 30, 100);
  assert.strictEqual(s.progress(item({sourceId: 'b', id: '9', title: 'Другое', originalTitle: 'title!'}), '2').t, 30);
  assert.strictEqual(s.progress(item({sourceId: 'b', id: '8', year: 2021}), '2'), null);
  assert.strictEqual(s.progress(item(), ep(2, {season: 2})), null);
  assert.strictEqual(s.progress(item(), ep(2)).t, 30);
});
test('history: one per episode, newest first, clear keeps lists and progress', () => {
  let now = 1000; const s = ZP.createStore(mem(), () => ++now), i = item();
  s.saveProgress(i, ep(1), 10, 100); s.saveProgress(i, ep(2), 10, 100); s.saveProgress(i, ep(1), 20, 100);
  assert.deepStrictEqual(s.history().map(h => [h.name, h.t]), [['1 серия', 20], ['2 серия', 10]]);
  s.toggle(i, 'fav'); s.clearHistory();
  assert.strictEqual(s.history().length, 0);
  assert.ok(s.has('a:1', 'fav') && s.progress('a:1', '1') && s.continueList().length === 1);
});
test('hasNew and markSeen', () => {
  const s = ZP.createStore(mem()), i = item();
  s.toggle(i, 'fav');
  assert.strictEqual(s.hasNew(item({seriesLabel: '2'})), true);
  s.markSeen(item({seriesLabel: '2'}));
  assert.strictEqual(s.hasNew(item({seriesLabel: '2'})), false);
});
test('corrupt json and failing setItem', () => {
  const m = mem(); m.m['zp.v1'] = '{oops';
  const s = ZP.createStore(m);
  assert.strictEqual(m.m['zp.backup'], '{oops');
  assert.strictEqual(s.list('fav').length, 0);
  const t = ZP.createStore({getItem: () => null, setItem: () => { throw new Error('full'); }});
  t.toggle(item(), 'fav');
  assert.strictEqual(t.list('fav').length, 1);
});
test('adult: pin both ways, hidden everywhere, returns after enabling', () => {
  const s = ZP.createStore(mem()), x = item({id: '2', title: 'X', originalTitle: '', category: 'adult'});
  assert.strictEqual(s.toggleAdult('0000'), false);
  assert.strictEqual(s.toggleAdult('8613'), true);
  assert.strictEqual(s.toggleAdult('0000'), false);
  assert.strictEqual(s.toggleAdult(), false);
  assert.strictEqual(s.settings().adult, true);
  s.settings().adult = false;
  assert.strictEqual(s.settings().adult, true);
  s.toggle(x, 'fav'); s.saveProgress(x, ep(1), 20, 100);
  s.toggleAdult('8613');
  assert.deepStrictEqual([s.list('fav').length, s.continueList().length, s.history().length], [0, 0, 0]);
  s.toggleAdult('8613');
  assert.deepStrictEqual([s.list('fav').length, s.continueList().length, s.history().length], [1, 1, 1]);
});
test('adult is off after restart', () => {
  const m = mem(), s = ZP.createStore(m);
  s.toggleAdult('8613');
  assert.strictEqual(s.settings().adult, true);
  assert.strictEqual(ZP.createStore(m).settings().adult, false);
});
test('adult tags', () => {
  const s = ZP.createStore(mem()), hidden = g => s.visible([item({genres: g})]).length === 0;
  assert.ok(hidden(['этти']) && hidden(['Этти']) && hidden(['сенэн-ай']) && hidden(['комедия. этти']));
  assert.ok(!hidden(['гарем']) && s.visible([item({ageRating: 'R18_PLUS'})]).length === 1);
  s.setTags(['гарем']);
  assert.ok(hidden(['гарем']));
  s.setTags(null);
  assert.ok(hidden(['гарем']), 'сохраняется последний список');
});
test('activeSources, defaults, voice, ignored, tv', () => {
  const m = mem(), s = ZP.createStore(m);
  const list = [{id: 'x', categories: ['anime']}, {id: 'p', categories: ['adult']}];
  assert.deepStrictEqual(s.activeSources(list).map(a => a.id), ['x']);
  s.setDefault('anime', 'x'); s.setVoice('a:1', 'v'); s.toggle(item(), 'ignored'); s.toggleTvFav('N'); s.setTvVariant('N', 'u');
  const t = ZP.createStore(m);
  assert.deepStrictEqual([t.settings().def.anime, t.voice('a:1'), t.ignored().has('a:1'), t.settings().tvFav.N, t.settings().tvVariant.N], ['x', 'v', true, true, 'u']);
});
