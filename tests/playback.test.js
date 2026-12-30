const test = require('node:test');
const assert = require('assert');
const ZP = require('../app/js/core.js');
require('../app/js/store.js');
require('../app/js/playback.js');

test('pickVoice and pickStream', () => {
  const v = [{id: 'a'}, {id: 'b'}];
  assert.deepStrictEqual(ZP.pickVoice(v, 'b'), {index: 1, fallback: false});
  assert.deepStrictEqual(ZP.pickVoice(v, 'z'), {index: 0, fallback: true});
  const s = [{quality: '720p'}, {quality: '480p'}];
  assert.strictEqual(ZP.pickStream(s, null), 0);
  assert.strictEqual(ZP.pickStream(s, '480p'), 1);
});
test('skipTarget', () => {
  const skip = {opening: {start: 10, end: 20}, ending: null};
  assert.strictEqual(ZP.skipTarget(skip, 15), 20);
  assert.strictEqual(ZP.skipTarget(skip, 25), null);
  assert.strictEqual(ZP.skipTarget(null, 1), null);
});
test('parseVtt', () => {
  const r = ZP.parseVtt('WEBVTT\n\n00:00:10.000 --> 00:00:20.000\nsprite.jpg#xywh=0,0,10,10\n', 'https://h/t/a.vtt');
  assert.deepStrictEqual(r, [{start: 10, end: 20, url: 'https://h/t/sprite.jpg#xywh=0,0,10,10'}]);
  assert.deepStrictEqual(ZP.parseVtt('garbage', 'https://h/'), []);
});
test('findSources: same year only, one failing source survives', async () => {
  const item = {sourceId: 'a', id: '1', title: 'Т', originalTitle: '', year: 2020};
  const mk = (id, items, err) => ({id, search: async () => { if (err) throw new Error(); return items; }});
  const r = await ZP.findSources(item, [mk('a', []), mk('b', [{id: '2', title: 'т', year: 2019}, {id: '3', title: 'Т', year: 2020}]), mk('c', [], true)]);
  assert.deepStrictEqual(r, [{sourceId: 'b', id: '3'}]);
});
test('kodik message only from the player origin', () => {
  const embed = 'https://kodik.info/seria/1';
  const msg = origin => ({origin, data: {key: 'kodik_player_time_update', value: 42}});
  assert.strictEqual(ZP.playerTime(msg('https://kodik.info'), embed), 42);
  assert.strictEqual(ZP.playerTime(msg('https://evil.example'), embed), null);
});
