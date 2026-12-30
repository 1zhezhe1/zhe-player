const test = require('node:test');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ZP = require('../app/js/core.js');
require('../adapters/doramaland.js');
const A = ZP.sources().find(s => s.id === 'doramaland');

let asked = [];
const route = routes => {
  asked = [];
  ZP.http.getText = async url => {
    asked.push(url);
    const hit = routes.find(([part]) => url.includes(part));
    if (!hit) throw new Error('нет ответа для ' + url);
    return hit[1];
  };
};

// куски ответов сайта, сокращённые
const catalog = JSON.stringify({ total: 1, items: [{
  id: 3565, url: '/chyotki-boga', name: 'Чётки Бога',
  poster: { x1: '/storage/generated/serials/3/v1/chyotki-boga.webp?v=4', x2: '/storage/generated/serials/3/v2/chyotki-boga.webp?v=4' },
  is_film: false, is_expected: false, alternative_names: ['Божественные чётки', 'Marble of God'],
  countries: ['Южная Корея'], genres: ['Мелодрама', 'История'], rating: 9, votes_label: '9 088 голосов',
  start_year: 2026, full_description: 'Корё в&nbsp;1258 году...',
}] });

const feed = `<div class="short-cinematic short-cinematic--episode"> <a href="/chyotki-boga-8-seriya" title="Чётки Бога 8 серия"></a>
<div class="short-cinematic__title">Чётки Бога</div> <span class="short-cinematic__episode-number">8 серия</span> </div>
<div class="short-cinematic short-cinematic--episode"> <a href="/chyotki-boga-7-seriya"></a>
<div class="short-cinematic__title">Чётки Бога</div> <span class="short-cinematic__episode-number">7 серия</span> </div>`;

const card = (href, n, sound) => `<div class="short-cinematic short-cinematic--episode short-cinematic--without-name"> <a href="/${href}" title="x"></a>
<div class="short-cinematic__img"> <img class="lazy" src="/storage/a.webp" data-srcset="/storage/x1/${href}.webp 1x, /storage/x2/${href}.webp 2x" alt=""> </div>
<div class="short-cinematic__sounds"> <a href="/${href}#s"><span>${sound}</span></a> </div> <span class="short-cinematic__episode-number">${n} серия</span> </div>`;

const title = `<ul><li class="current" itemprop="itemListElement"> <span itemprop="name">Чётки Бога</span> </li></ul>
<div class="catalog serial-list-episodes">${card('chyotki-boga-3-seriya', 3, 'Превью (оригинал)')}${card('chyotki-boga-2-seriya', 2, 'RuDub')}${card('chyotki-boga-1-seriya', 1, 'RuDub')}</div>
<div id="about-serial"><div class="about-serial-header__subtitle" itemprop="alternativeHeadline">Marble of God / Sacred Jewel</div>
<meta itemprop="ratingValue" content="9.2" /> <meta itemprop="ratingCount" content="75" />
<div class="about-serial-poster"> <img class="lazy" srcset="data:image/gif;base64,AA" data-srcset="/storage/generated/serials/3/v2/chyotki-boga.webp?v=4 1x" alt=""> </div>
<span class="font-light-16">Дата выхода: </span><span class="font-light-18" itemprop="dateCreated">4 декабря 2026</span>
<span class="font-light-18 lowercase" itemprop="genre"> Мелодрама, История </span>
<span class="font-light-16">Страна: </span> <span class="font-light-18" itemprop="countryOfOrigin"> Южная Корея </span>
<span class="font-light-16">Оригинальное: </span><span class="font-light-18">신의 구슬</span>
<span class="font-light-16">Количество серий: </span><span class="font-light-18" itemprop="numberOfEpisodes">14</span>
<div class="spoiler__content" itemprop="description"> <p>Долгое &laquo;путешествие&raquo;.</p> </div></div>`;

const player = `<a role="tab" href="javascript:;" class="swiper-slide tabs-list__item" data-sound-id="#rudub" data-url-player="//a.jaswish.com/k?v=aaa&amp;s=8" aria-selected="true" > <h3>Озвучка RuDub</h3> </a>
<a role="tab" class="tabs-list__item" data-sound-id="#subtitry" data-url-player="//a.jaswish.com/k?v=bbb&amp;s=8" > <h3>Субтитры</h3> </a>`;

const film = `<li class="current"> <span itemprop="name">Тоже</span> </li><div class="category-catalog film-catalog">
<iframe title="Смотреть Тоже" id="lazy-player2" data-src="//a.jaswish.com/l0i?sou=dis" frameborder="0"></iframe>`;

test('new episodes feed is matched with the JSON catalog, no repeats', async () => {
  route([['html/episodes?page=1', feed], ['html/serials?', catalog]]);
  const r = await A.latest(1, 'doramy');
  assert.strictEqual(r.items.length, 1);
  const i = r.items[0];
  assert.deepStrictEqual([i.id, i.originalTitle, i.rating, i.seriesLabel, i.country, i.category], ['chyotki-boga', 'Marble of God', 4.5, '8 серия', 'Южная Корея', 'doramy']);
  assert.ok(i.poster.startsWith('https://dorama.land/storage/'));
});

test('episodes: one page on opening the title, player address when the episode is opened', async () => {
  route([['chyotki-boga-1-seriya', player], ['/chyotki-boga', title]]);
  const list = await A.episodes('chyotki-boga');
  assert.strictEqual(asked.length, 1);
  assert.deepStrictEqual(list.map(e => [e.id, e.number]), [['1', 1], ['2', 2]]);
  assert.deepStrictEqual(list[0].voices.map(v => [v.name, v.embedUrl]), [['RuDub', null]]);
  const voices = await list[0].resolve();
  assert.deepStrictEqual(voices[0], {id: 'rudub', name: 'RuDub', embedUrl: 'https://a.jaswish.com/k?v=aaa&s=8', streams: null});
});

test('film has one episode, announcement explains there is no player', async () => {
  route([['/tozhe', film]]);
  assert.strictEqual((await A.episodes('tozhe'))[0].voices[0].embedUrl, 'https://a.jaswish.com/l0i?sou=dis');
  route([['/anons', '<div class="film-catalog"></div>']]);
  await assert.rejects(A.episodes('anons'), {code: 'PLAYER'});
});

test('browser check and bad id', async () => {
  route([['/x', '<title>Just a moment...</title>']]);
  await assert.rejects(A.details('x'), {code: 'CHALLENGE'});
  route([]);
  await assert.rejects(A.details('search'), {code: 'BAD_ID'});
  assert.strictEqual(asked.length, 0);
});

test('search: quick search at first, then the own copy of the catalog, rebuilt once a day', async () => {
  const data = {};
  ZP.storage = {getItem: k => data[k] || null, setItem: (k, v) => { data[k] = v; }};
  const quick = '<div class="search-item"><a href="/chyotki-boga" class="search-item-wrap"><h2 class="search-item__title">Чётки Бога</h2></a></div>';
  route([['search/short', quick], ['html/serials?', catalog], ['/chyotki-boga', title]]);
  assert.strictEqual((await A.search('чётки'))[0].id, 'chyotki-boga');
  await new Promise(r => setTimeout(r, 20));
  assert.ok(data['zp.doramaland.index']);
  route([]);
  for (const q of ['четки бога', 'Marble', 'божественные']) assert.deepStrictEqual((await A.search(q)).map(i => i.id), ['chyotki-boga'], q);
  assert.deepStrictEqual(await A.search('гоблин'), []);
  assert.strictEqual(asked.length, 0);
});

// страницы, сохранённые из браузера
const dir = path.join(__dirname, 'fixtures', 'doramaland');
const skip = fs.existsSync(dir) ? false : 'нет сохранённых страниц';
const read = name => fs.readFileSync(path.join(dir, name + '.html'), 'utf8');

test('saved pages: series, its episodes and a film', {skip}, async () => {
  route([['-seriya', read('episode')], ['/solnce-skvoz-dozhd', read('serial')], ['/tozhe-2022-a', read('film')]]);
  const d = await A.details('solnce-skvoz-dozhd');
  assert.deepStrictEqual([d.title, d.year, d.category, d.rating], ['Солнце сквозь дождь', 2026, 'doramy', 4.8]);
  assert.ok(d.description && d.originalTitle && d.genres.includes('драма') && d.poster.startsWith('https://'));
  const e = await A.episodes('solnce-skvoz-dozhd');
  assert.deepStrictEqual([e.length, e[0].number, e[23].number], [24, 1, 24]);
  const voices = await e[23].resolve();
  assert.deepStrictEqual(voices.map(v => v.id), e[23].voices.map(v => v.id));
  assert.ok(voices.every(v => v.embedUrl.startsWith('https://a.jaswish.com/') && !v.embedUrl.includes('&amp;')));
  assert.strictEqual((await A.details('tozhe-2022-a')).category, 'film');
  // адрес плеера на сохранённой странице фильма заменён браузером на локальный файл: плеер фильма проверяется выше
});
