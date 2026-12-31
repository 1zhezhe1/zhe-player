const test = require('node:test');
const assert = require('assert');
require('../app/js/core.js');
const ZP = require('../app/js/jellyfin.js');

test('channels and playback; the live stream is closed on the server', async () => {
  const posts = [];
  const j = ZP.jellyfin({url: 'http://s:8096/', key: 'K'}, {
    getJSON: async url => url.includes('/Users')
      ? [{Id: 'admin', Policy: {IsAdministrator: true}}, {Id: 'tv', Policy: {}}]
      : {Items: [{Id: 'c1', Name: 'One', ImageTags: {Primary: 't'}}, {Id: 'c2', Name: 'Two'}]},
    postJSON: async url => { posts.push(url); return url.includes('PlaybackInfo') ? {MediaSources: [{TranscodingUrl: '/videos/x/master.m3u8?a=1', LiveStreamId: 'L 1'}]} : {}; }
  });
  assert.deepStrictEqual(await j.channels(), [{id: 'c1', name: 'One', logo: 'http://s:8096/Items/c1/Images/Primary'}, {id: 'c2', name: 'Two', logo: ''}]);
  const s = await j.open('c1');
  assert.strictEqual(s.url, 'http://s:8096/videos/x/master.m3u8?a=1');
  assert.ok(posts[0].includes('/Items/c1/PlaybackInfo?userId=tv&'));
  s.close();
  assert.strictEqual(posts[1], 'http://s:8096/LiveStreams/Close?liveStreamId=L%201&ApiKey=K');
});
