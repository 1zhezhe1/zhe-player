const test = require('node:test');
const assert = require('assert');
const fs = require('fs');
const path = require('path');

let DOMParser = null;
try { DOMParser = require('linkedom').DOMParser; } catch (e) { /* не зависимость проекта: NODE_PATH с установленным linkedom */ }
const dir = path.join(__dirname, 'fixtures', 'doramy');
const skip = !DOMParser || !fs.existsSync(dir) ? 'нет сохранённых страниц или linkedom' : false;
const create = require('../adapters/doramy.js');
const page = name => fs.readFileSync(path.join(dir, name + '.html'), 'utf8');
const client = body => create({DOMParser, minInterval: 0, fetch: async () => ({status: 200, headers: {get: () => null}, text: async () => body()})});

test('latest maps cards', {skip}, async () => {
  const r = await client(() => page('home')).latest(1);
  assert.strictEqual(r.items.length, 10);
  assert.ok(r.items.every(i => i.title && (i.category === 'doramy' || i.category === 'film')));
});
test('category film/doramy', {skip}, async () => {
  const r = await client(() => page('page-2')).latest(2);
  assert.deepStrictEqual([...new Set(r.items.map(i => i.category))].sort(), ['doramy', 'film']);
});
test('challenge page throws code CHALLENGE', async () => {
  const api = client(() => '<script>get_jhash()</script>');
  await assert.rejects(api.latest(1), {code: 'CHALLENGE'});
});
