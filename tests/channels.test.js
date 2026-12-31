const test = require('node:test');
const assert = require('assert');
const ZP = require('../app/js/core.js');
require('../app/js/channels.js');
const m3u = ['#EXTM3U', '#EXTINF:-1 tvg-logo="l.png" group-title="News;General",Russia-1 HD (1080p)', 'http://a/1',
  '#EXTINF:-1 group-title="News",Russia-1 +4 (1080p)', 'http://a/2',
  '#EXTINF:-1 http-referrer="x",Ref', 'http://a/3',
  '#EXTINF:-1,Agent', '#EXTVLCOPT:http-user-agent=x', 'http://a/4',
  '#EXTINF:-1 group-title="News",360°', 'http://a/5', '#EXTINF:-1 group-title="News",360° News', 'http://a/6'].join('\r\n');

test('parse: fields, header channels skipped, garbage', () => {
  const l = ZP.parseM3U(m3u);
  assert.deepStrictEqual(l[0], {name: 'Russia-1 HD (1080p)', logo: 'l.png', group: 'News', url: 'http://a/1'});
  assert.strictEqual(l.length, 4);
  assert.deepStrictEqual(ZP.parseM3U('<html></html>'), []);
  assert.deepStrictEqual(ZP.parseM3U(''), []);
});
test('group variants', () => {
  const g = ZP.groupChannels(ZP.parseM3U(m3u));
  assert.deepStrictEqual(g.map(c => c.name), ['Russia-1', '360°', '360° News']);
  assert.deepStrictEqual(g[0].variants.map(v => v.shift), [0, 4]);
  const q = ZP.groupChannels([{name: 'K (576p)', url: 'a', group: 'x'}, {name: 'K (1080p)', url: 'b', group: 'x'}]);
  assert.deepStrictEqual(q[0].variants.map(v => v.url), ['b', 'a']);
});

test('weak link: lower quality of the same time shift', () => {
  const c = ZP.groupChannels([{name: 'K HD', url: 'hd', group: 'x'}, {name: 'K SD', url: 'sd', group: 'x'}, {name: 'K +4', url: 'p4', group: 'x'}])[0];
  assert.strictEqual(ZP.lowerVariant(c, c.variants[0]).url, 'sd');
  assert.strictEqual(ZP.lowerVariant(c, c.variants[1]), null);
});
test('three bufferings in a minute mean a weak link', () => {
  let n = 0;
  const w = ZP.stallWatch(() => n++);
  w(true); w(true); w(false); w(true); w(false);
  assert.strictEqual(n, 0);
  w(true); w.stop();
  assert.strictEqual(n, 1);
});
