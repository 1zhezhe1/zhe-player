(function () {
  var root = typeof window === 'object' && window ? window : global;
  var ZP = root.ZP = root.ZP || {};
  var sources = [];
  var METHODS = ['latest', 'search', 'details', 'episodes'];

  ZP.register = function (a) {
    if (!a || a.apiVersion !== 1 || !a.id || METHODS.some(function (m) { return typeof a[m] !== 'function'; })) return false;
    sources = sources.filter(function (s) { return s.id !== a.id; }).concat(a);
    return true;
  };
  ZP.sources = function () { return sources.slice(); };

  function fail(code, message) { var e = new Error(message); e.code = code; return e; }
  function request(url, options, type) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open(options.method || 'GET', url);
      x.timeout = 20000;
      if (options.method === 'POST') x.setRequestHeader('Content-Type', options.type || 'application/x-www-form-urlencoded');
      x.onerror = x.ontimeout = function () { reject(fail('NETWORK', 'network: ' + url)); };
      x.onload = function () {
        if (x.status < 200 || x.status >= 300) return reject(fail('HTTP', 'http ' + x.status + ': ' + url));
        if (type === 'text') return resolve(x.responseText);
        try { resolve(JSON.parse(x.responseText)); } catch (e) { reject(fail('PARSE', 'bad json: ' + url)); }
      };
      x.send(options.body || null);
    });
  }
  ZP.http = {
    getJSON: function (url) { return request(url, {}); },
    getText: function (url) { return request(url, {}, 'text'); },
    postForm: function (url, fields) {
      var body = Object.keys(fields).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(fields[k]); }).join('&');
      return request(url, {method: 'POST', body: body});
    },
    // пустой ответ (204) — не ошибка
    postJSON: function (url, data) {
      return request(url, {method: 'POST', type: 'application/json', body: JSON.stringify(data)}, 'text').then(function (t) { return t ? JSON.parse(t) : {}; });
    }
  };

  function loadScript(url) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = url; s.onload = resolve; s.onerror = function () { reject(fail('NETWORK', 'script: ' + url)); };
      document.head.appendChild(s);
    });
  }

  // порядок списка = порядок источников по умолчанию, поэтому грузим по очереди
  ZP.loadAdapters = function (base, deps) {
    var getJSON = (deps && deps.getJSON) || ZP.http.getJSON, load = (deps && deps.loadScript) || loadScript;
    var result = {loaded: [], failed: []};
    return getJSON(base + 'index.json?t=' + Date.now()).then(function (list) {
      return list.filter(function (e) { return e.enabled !== false; }).reduce(function (chain, e) {
        return chain.then(function () { return load(base + e.file + '?v=' + e.version); }).then(function () {
          result[sources.some(function (s) { return s.id === e.id; }) ? 'loaded' : 'failed'].push(e.id);
        }, function () { result.failed.push(e.id); });
      }, Promise.resolve());
    }).then(function () { return result; });
  };

  if (typeof module === 'object') module.exports = ZP;
})();
