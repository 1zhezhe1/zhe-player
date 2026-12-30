const test = require('node:test');
const assert = require('assert');
const ZP = require('../app/js/nav.js');
require('../app/js/playback.js');

test('digits of the remote', () => {
  assert.strictEqual(ZP.digit(48), '0');
  assert.strictEqual(ZP.digit(56), '8');
  assert.strictEqual(ZP.digit(13), null);
});
test('commands only for players that accept them', () => {
  assert.deepStrictEqual(ZP.playerCommand('https://kodik.info/s/1', 'seek', 30), {key: 'kodik_player_api', value: {method: 'seek', seconds: 30}});
  assert.strictEqual(JSON.parse(ZP.playerCommand('https://www.youtube.com/embed/x', 'pause')).func, 'pauseVideo');
  assert.strictEqual(ZP.playerCommand('https://playep.pro/pl/1', 'play'), null);
});
