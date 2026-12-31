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

test('programme guide: time zone, entities, only the next day', async () => {
  const p = (from, to, title) => '<programme start="' + from + '" stop="' + to + '" channel="7">\n <title>' + title + '</title></programme>';
  const now = Date.UTC(2026, 11, 31, 17, 45);
  const g = await ZP.parseEPG(p('20261231203000 +0300', '20261231210000 +0300', 'A &amp; B') + p('20261231180000 +0000', '20261231190000 +0000', 'Next')
    + p('20261231100000 +0000', '20261231110000 +0000', 'old') + p('20270103100000 +0000', '20270103110000 +0000', 'far'), now);
  assert.deepStrictEqual(g['7'].map(x => x.title), ['A & B', 'Next']);
  const a = ZP.onAir(g['7'], now);
  assert.deepStrictEqual([a.now.title, a.next.title], ['A & B', 'Next']);
  assert.deepStrictEqual(ZP.onAir(undefined, now), {now: null, next: null});
  assert.strictEqual(ZP.parseM3U('#EXTINF:-1 tvg-id="7",K\nhttp://a/1')[0].id, '7');
});

test('adult channels follow the project rules', () => {
  require('../app/js/store.js');
  const store = ZP.createStore({getItem: () => null, setItem: () => {}});
  const adult = (name, group) => ZP.isAdultChannel({name: name, group: group}, store.isAdult);
  assert.deepStrictEqual([adult('A', '18+'), adult('B XXX', 'TV'), adult('C', 'Этти'), adult('Юрий ТВ', 'TV')], [true, true, true, false]);
  store.setTags(['спорт']);
  assert.strictEqual(adult('D', 'Спорт'), true);
});

test('time shifts in brackets are one channel; search ignores case and ё', () => {
  const g = ZP.groupChannels(ZP.parseM3U(['#EXTINF:-1 tvg-id="4" ,Первый канал (+4) HD', 'http://a/4', '#EXTINF:-1 tvg-id="1" ,Первый канал', 'http://a/1',
    '#EXTINF:-1 tvg-id="2" ,Первый канал (+2)', 'http://a/2', '#EXTINF:-1,Ёлки', 'http://a/e'].join('\n')));
  assert.deepStrictEqual(g.map(c => c.name), ['Первый канал', 'Ёлки']);
  assert.deepStrictEqual(g[0].variants.map(v => [v.label, v.id]), [['обычный', '1'], ['+2', '2'], ['+4 HD', '4']]);
  assert.strictEqual(g[0].id, '1');
  assert.deepStrictEqual(ZP.findChannels(g, ' елк').map(c => c.name), ['Ёлки']);
  assert.strictEqual(ZP.findChannels(g, '').length, 2);
});

test('plain, HD and UHD are one channel; TNT is a favourite once', () => {
  const g = ZP.groupChannels([{name: 'Cinema', url: 'a', group: 'x'}, {name: 'Cinema UHD', url: 'b', group: 'x'}]);
  assert.deepStrictEqual([g.length, g[0].variants.map(v => v.label)], [1, ['UHD', 'обычный']]);
  require('../app/js/store.js');
  const box = {}, mem = {getItem: k => box[k] || null, setItem: (k, v) => { box[k] = v; }};
  const s = ZP.createStore(mem);
  assert.strictEqual(s.settings().tvFav['ТНТ'], true);
  s.toggleTvFav('ТНТ');
  assert.strictEqual(ZP.createStore(mem).settings().tvFav['ТНТ'], undefined);
});
