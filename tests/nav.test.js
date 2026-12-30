const test = require('node:test');
const assert = require('assert');
const ZP = require('../app/js/core.js');
require('../app/js/nav.js');

test('key codes', () => {
  assert.deepStrictEqual([37, 38, 39, 40, 13, 10009, 27, 8, 10252, 415, 19, 413, 417, 412, 1].map(ZP.keyName),
    ['left', 'up', 'right', 'down', 'ok', 'back', 'back', 'back', 'playpause', 'play', 'pause', 'stop', 'ff', 'rw', null]);
});
test('3x3 grid', () => {
  const r = [];
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) r.push({x: x * 110, y: y * 110, width: 100, height: 100});
  assert.strictEqual(ZP.pickNext(r, 4, 'right'), 5);
  assert.strictEqual(ZP.pickNext(r, 4, 'down'), 7);
  assert.strictEqual(ZP.pickNext(r, 5, 'right'), -1);
});
