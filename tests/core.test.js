const test = require('node:test');
const assert = require('assert');
const fresh = () => { delete require.cache[require.resolve('../app/js/core.js')]; global.window = undefined; delete global.ZP; return require('../app/js/core.js'); };
const good = id => ({id, name: id, icon: '', apiVersion: 1, categories: ['anime'], latest() {}, search() {}, details() {}, episodes() {}});

test('register rejects other apiVersion', () => {
  const ZP = fresh();
  assert.strictEqual(ZP.register({id: 'x', apiVersion: 2}), false);
  assert.strictEqual(ZP.sources().length, 0);
});

test('one broken adapter does not stop others', async () => {
  const ZP = fresh();
  const r = await ZP.loadAdapters('base/', {
    getJSON: async () => [{id: 'a', file: 'a.js', version: 1}, {id: 'b', file: 'b.js', version: 1}],
    loadScript: async url => { if (url.includes('b.js')) throw new Error('x'); ZP.register(good('a')); }
  });
  assert.deepStrictEqual(r, {loaded: ['a'], failed: ['b']});
});

test('disabled adapter skipped, script url has version', async () => {
  const ZP = fresh(), urls = [];
  await ZP.loadAdapters('base/', {
    getJSON: async () => [{id: 'a', file: 'a.js', version: 3}, {id: 'b', file: 'b.js', version: 1, enabled: false}],
    loadScript: async url => { urls.push(url); ZP.register(good('a')); }
  });
  assert.deepStrictEqual(urls, ['base/a.js?v=3']);
});
