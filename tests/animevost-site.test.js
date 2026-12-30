const test = require('node:test');
const assert = require('assert');
const ZP = require('../app/js/core.js');
require('../adapters/animevost.js');
const A = ZP.sources().find(s => s.id === 'animevost');
const block = (id, title, genre) => `<div class="shortstoryHead"> <h2> <a href="https://animevost.org/tip/tv/${id}-x.html">${title}</a> </h2></div>
<img class="imgRadius" src="/uploads/${id}.png" /><p><strong>Год выхода: </strong>2027</p><p><strong>Жанр: </strong>${genre}</p>`;
const HOME = block(2, 'Анонс / Preview [1 серия - 4 января]', 'этти') + block(1, 'Старый / Old [1-2 из 3]', 'драма') +
  '';
ZP.http.getText = async () => HOME;
ZP.http.getJSON = async () => ({state: {count: 2}, data: [{id: 3, title: 'Из API / Api'}, {id: 1, title: 'Старый / Old', year: '2027'}]});

test('first page follows the site: announcements on top, the rest from the API', async () => {
  const r = await A.latest(1);
  assert.deepStrictEqual(r.items.map(i => i.id), ['2', '1', '3']);
  assert.deepStrictEqual([r.items[0].title, r.items[0].year, r.items[0].seriesLabel, r.items[0].genres, r.items[0].poster],
    ['Анонс', 2027, '1 серия - 4 января', ['этти'], 'https://animevost.org/uploads/2.png']);
});
