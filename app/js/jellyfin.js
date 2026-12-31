// Live TV с вашего сервера Jellyfin через его официальный API. Адрес и ключ — в jellyfin-key.js.
(function () {
  var root = typeof window === 'object' && window ? window : global;
  var ZP = root.ZP = root.ZP || {};

  // только HLS: сервер сам перекладывает или перекодирует поток канала под телевизор
  var PROFILE = {MaxStreamingBitrate: 20000000, DirectPlayProfiles: [],
    TranscodingProfiles: [{Type: 'Video', Container: 'ts', Protocol: 'hls', VideoCodec: 'h264', AudioCodec: 'aac,mp3,ac3'}]};

  ZP.jellyfin = function (cfg, http) {
    var base = String(cfg.url || '').replace(/\/+$/, ''), user = null;
    var api = function (path) { return base + path + (path.indexOf('?') === -1 ? '?' : '&') + 'ApiKey=' + encodeURIComponent(cfg.key); };
    // смотрим от имени обычного пользователя, а не администратора, если такой есть
    var userId = function () {
      if (user) return Promise.resolve(user);
      return http.getJSON(api('/Users')).then(function (list) {
        var u = list.filter(function (x) { return !(x.Policy && x.Policy.IsAdministrator); })[0] || list[0];
        return (user = u.Id);
      });
    };
    return {
      channels: function () {
        return userId().then(function (id) { return http.getJSON(api('/LiveTv/Channels?userId=' + id)); }).then(function (r) {
          return r.Items.map(function (c) {
            return {id: c.Id, name: c.Name, logo: c.ImageTags && c.ImageTags.Primary ? base + '/Items/' + c.Id + '/Images/Primary' : ''};
          });
        });
      },
      // → {url, close()}; close освобождает тюнер на сервере
      open: function (channelId) {
        return userId().then(function (id) {
          return http.postJSON(api('/Items/' + channelId + '/PlaybackInfo?userId=' + id + '&AutoOpenLiveStream=true&IsPlayback=true'), {DeviceProfile: PROFILE});
        }).then(function (r) {
          var m = r.MediaSources && r.MediaSources[0];
          if (!m || !m.TranscodingUrl) throw new Error('jellyfin: нет потока ' + (r.ErrorCode || ''));
          return {url: base + m.TranscodingUrl, close: function () {
            if (m.LiveStreamId) http.postJSON(api('/LiveStreams/Close?liveStreamId=' + encodeURIComponent(m.LiveStreamId)), {}).catch(function () {});
          }};
        });
      }
    };
  };

  if (typeof module === 'object') module.exports = ZP;
})();
