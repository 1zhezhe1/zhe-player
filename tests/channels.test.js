const test = require('node:test');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
require('../app/js/core.js');
const ZP = require('../app/js/channels.js');

test('streams: a string or {label, url}; anything but http is dropped', () => {
  const c = ZP.readChannels([{name: 'A', streams: ['http://a/1', {label: '+4', url: 'https://a/2'}, 'javascript:1']}, {name: 'B'}, null, {}]);
  assert.deepStrictEqual(c.map(x => x.name), ['A', 'B']);
  assert.deepStrictEqual(c[0].variants, [{url: 'http://a/1', embed: false, label: 'вариант 1'}, {url: 'https://a/2', embed: false, label: '+4'}]);
  const ok = ZP.readChannels([{name: 'O', streams: ['https://ok.ru/video/123']}])[0].variants[0];
  assert.deepStrictEqual([ok.url, ok.embed], ['https://ok.ru/videoembed/123?autoplay=1', true]);
  assert.deepStrictEqual([c[1].variants, c[1].group], [[], 'Разное']);
  assert.deepStrictEqual(ZP.readChannels('x'), []);
});

test('the channel list is readable and every channel has a picture', () => {
  const list = ZP.readChannels(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'channels.json'), 'utf8')));
  assert.ok(list.length > 100);
  assert.ok(list.every(c => c.logo.startsWith('https://smotret.tv/images/') && c.group));
});
