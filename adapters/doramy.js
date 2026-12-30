// doramy.club: разбор страниц. Проверку на бота не решает и не обходит (code CHALLENGE).
(function () {
  var ZP = typeof module === 'object' ? require('../app/js/core.js') : window.ZP;
  'use strict';

  var BASE = 'https://doramy.club';
  var AUTO_VARIANT = 'Автоперевод';

  /**
   * Ошибка клиента. code: CHALLENGE, BLOCKED, RATE_LIMIT, NOT_FOUND, HTTP,
   * NETWORK, PARSE, BAD_ARGUMENT.
   */
  class DoramyError extends Error {
    constructor(code, message, extra) {
      super(message);
      this.name = 'DoramyError';
      this.code = code;
      Object.assign(this, extra || {});
    }
  }

  // ---------- мелкие помощники ----------

  const all = (node, selector) => Array.from(node.querySelectorAll(selector));
  const clean = (s) => String(s || '').replace(/[\s\u00a0]+/g, ' ').trim();
  const textOf = (node) => (node ? clean(node.textContent) || null : null);

  function absoluteUrl(src, base) {
    if (!src) return null;
    const url = new URL(src, base);
    url.protocol = 'https:';
    return url.href;
  }

  /** Номер и имя страницы из адреса: https://doramy.club/62056-chyotki-boga.html -> 62056-chyotki-boga */
  function idFromUrl(href) {
    const m = /\/(\d+-[^\/?#]+)\.html(?:[?#].*)?$/.exec(href || '');
    return m ? m[1] : null;
  }

  function emptyItem(id) {
    return {
      id: id, title: null, originalTitle: null, poster: null, year: null, type: null,
      country: null, description: null, genres: [], rating: null, seriesLabel: null
    };
  }

  /** Строки таблицы «Страна, год» и «Жанры» (без пометки «О фильме» / «Вэб-дорама»). */
  function applyTags(item, table) {
    if (!table) return;
    const rows = all(table, 'tr')
      .filter((tr) => !tr.querySelector('.o-filme'))
      .map((tr) => clean(tr.textContent));
    const first = rows[0] || '';
    const m = /^(?:(.*?),\s*)?((?:19|20)\d\d)$/.exec(first);
    if (m) {
      item.country = m[1] || null;
      item.year = Number(m[2]);
    } else {
      item.country = first || null;
    }
    item.genres = (rows[1] || '').split(',').map((g) => clean(g).toLowerCase()).filter(Boolean);
  }

  /**
   * «8 из 14»: строки «Сериал:», «Озвучка:», «Субтитры:».
   * Счётчики вышедших серий сайт помечает элементом i.s2; строка «Озвучка:» со студией его не имеет.
   */
  function seriesInfo(rows) {
    let total = null;
    const released = [];
    for (const row of rows) {
      const cells = all(row, 'td');
      const label = clean((row.querySelector('.i1, .s1') || cells[0] || row).textContent);
      const counter = row.querySelector('.s2');
      if (label === 'Сериал:') {
        total = clean(row.textContent.replace('Сериал:', '')) || null;
      } else if (counter && (label === 'Озвучка:' || label === 'Субтитры:')) {
        const n = /\d+/.exec(counter.textContent);
        if (n) released.push({ kind: label.slice(0, -1).toLowerCase(), count: n[0] });
      }
    }
    let text = total;
    if (released.length) {
      const max = total && /\d+/.exec(total);
      text = released
        .map((r) => r.kind + ': ' + r.count + (max ? ' из ' + max[0] : ''))
        .join(', ');
    }
    return { isSeries: total !== null, label: text };
  }

  // ---------- разбор страниц (без сети) ----------

  function parseCard(card, base) {
    const link = card.querySelector('.img-link a');
    const id = link && idFromUrl(link.getAttribute('href'));
    if (!id) return null;
    const item = emptyItem(id);
    const img = link.querySelector('img');
    item.title = textOf(link.querySelector('span'));
    item.originalTitle = textOf(card.querySelector('em'));
    item.poster = img ? absoluteUrl(img.getAttribute('src'), base) : null;
    applyTags(item, card.querySelector('table:not(.table-hom)'));
    const info = seriesInfo(all(card, '.table-hom tr'));
    // У фильмов на карточке нет строки «Сериал:».
    item.type = info.isSeries ? 'сериал' : 'фильм';
    item.seriesLabel = info.label;
    return item;
  }

  /** @returns {{items: object[], hasMore: boolean, noResults: boolean}} */
  function parseList(doc, base) {
    const cards = all(doc, 'article section.post-list');
    const items = [];
    let skipped = 0;
    for (const card of cards) {
      const item = parseCard(card, base);
      if (item && item.title) items.push(item);
      else skipped++;
    }
    if (skipped) console.warn('doramy: не разобрано карточек: ' + skipped + ' из ' + cards.length);
    const noResults = !!doc.querySelector('article .s-no');
    if (!items.length && !noResults) {
      throw new DoramyError('PARSE', 'На странице списка не найдено ни одной карточки: вёрстка изменилась?');
    }
    return { items: items, hasMore: !!doc.querySelector('.art-pager a.next'), noResults: noResults };
  }

  /** Убеждаемся, что пришла страница того тайтла, который просили. */
  function checkTitlePage(doc, id) {
    if (!doc.querySelector('article .post-singl h1')) {
      throw new DoramyError('PARSE', 'Это не страница тайтла: ' + id);
    }
    const meta = doc.querySelector('meta[property="og:url"]');
    const got = meta && idFromUrl(meta.getAttribute('content'));
    if (got && parseInt(got, 10) !== parseInt(id, 10)) {
      throw new DoramyError('NOT_FOUND', 'Вместо ' + id + ' сайт отдал ' + got);
    }
  }

  function parseDetails(doc, id, base) {
    checkTitlePage(doc, id);
    const item = emptyItem(id);
    const og = doc.querySelector('meta[property="og:title"]');
    item.title = clean(og && og.getAttribute('content')) ||
      clean(doc.querySelector('article h1').textContent).replace(/\s+(дорама\s+)?\(\d{4}\)$/i, '');
    const img = doc.querySelector('.post-singl img.s-poster');
    item.poster = img ? absoluteUrl(img.getAttribute('src'), base) : null;
    const tags = doc.querySelector('.post-singl .table-tag');
    applyTags(item, tags);

    const info = seriesInfo(all(doc, '.post-singl .table-sin tr'));
    const mark = tags ? textOf(tags.querySelector('.o-filme')) : null;
    if (info.isSeries) item.type = 'сериал';
    else if (mark === 'О фильме') item.type = 'фильм';
    item.seriesLabel = info.label;

    const box = doc.querySelector('[itemprop="description"]');
    if (box) {
      const paragraphs = all(box, 'p').map((p) => clean(p.textContent)).filter(Boolean);
      item.description = (paragraphs.length ? paragraphs.join('\n\n') : clean(box.textContent)) || null;
    }

    const value = parseFloat(textOf(doc.querySelector('[itemprop="ratingValue"]')));
    // Шкала сайта 1..10, приводим к 0..5. Ноль означает, что оценок нет.
    if (value > 0 && value <= 10) item.rating = Math.round(value * 50) / 100;
    return item;
  }

  /**
   * Разбор вызова uvk.show([варианты], [[адреса], ...]) из страницы. Код не выполняется.
   * Адрес iframe сайт строит как '//' + decodeURIComponent(строка).
   */
  function parsePlaylist(script) {
    const m = /uvk\.show\(\s*\[([^\]]*)\]\s*,\s*\[([\s\S]*)\]\s*\)/.exec(script);
    if (!m) throw new DoramyError('PARSE', 'Не разобран список серий uvk.show');
    const strings = (s) => (s.match(/'[^']*'|"[^"]*"/g) || []).map((q) => q.slice(1, -1));
    const names = strings(m[1]);
    const lists = (m[2].match(/\[[^\]]*\]/g) || []).map(strings);
    if (!names.length || names.length !== lists.length) {
      throw new DoramyError('PARSE', 'Число вариантов не совпадает с числом списков серий');
    }
    return names.map((name, i) => ({ variant: name, urls: lists[i].map(decodeURIComponent) }));
  }

  function parseEpisodes(doc, id, base) {
    checkTitlePage(doc, id);
    const player = doc.querySelector('.player');
    if (!player) return []; // на странице нет плеера: серий нет
    const tabs = all(player, '.tabs li').map((li) => clean(li.textContent));
    const boxes = all(player, '.container .box');
    const isFilm = !!doc.querySelector('.table-tag .o-filme') &&
      clean(doc.querySelector('.table-tag .o-filme').textContent) === 'О фильме';
    const episodes = [];
    const used = {};

    function add(variant, number, name, src) {
      const url = absoluteUrl(src, base);
      let key = id + '|' + variant + '|' + (number === null ? 'all' : number);
      used[key] = (used[key] || 0) + 1;
      if (used[key] > 1) key += '|' + used[key];
      episodes.push({ id: key, number: number, name: name, variant: variant, embedUrl: url });
    }

    // Вид плеера виден по адресу: /seria/, /video/, /uv/ — один ролик; /season/, /serial/ — весь сезон.
    const kind = (src) => (/^(?:https?:)?\/\/[^\/]+\/([a-z]+)\//.exec(src) || [])[1];
    const rows = all(doc, '.post-singl .table-sin tr');

    /** Сколько серий этого варианта заявлено на странице: счётчик «Озвучка:»/«Субтитры:», иначе «Сериал:». */
    function announced(variant) {
      let total = 0;
      for (const row of rows) {
        const text = clean(row.textContent);
        const n = parseInt((/\d+/.exec(text) || [])[0], 10) || 0;
        if (row.querySelector('.s2') && text.indexOf(variant + ':') === 0) return n;
        if (text.indexOf('Сериал:') === 0) total = n;
      }
      return total;
    }

    boxes.forEach((box, i) => {
      const tab = tabs[i] || 'Дорама';
      if (/трейлер/i.test(tab)) return;
      for (const script of all(box, 'script')) {
        if (script.textContent.indexOf('uvk.show') === -1) continue;
        for (const list of parsePlaylist(script.textContent)) {
          list.urls.forEach((raw, index) => {
            const src = '//' + raw.replace(/^(https?:)?\/\//, '');
            // Единственный /uv/ у сериала на много серий — это один плеер на все серии.
            const whole = kind(src) === 'season' || kind(src) === 'serial' ||
              (kind(src) === 'uv' && list.urls.length === 1 && !isFilm && announced(list.variant) > 1);
            const one = list.variant !== AUTO_VARIANT && !whole;
            const number = one ? index + 1 : null;
            add(list.variant, number,
              one ? number + ' серия' : (list.variant === AUTO_VARIANT ? 'Выбор серий в плеере' : null), src);
          });
        }
      }
      for (const frame of all(box, 'iframe')) {
        const src = frame.getAttribute('src');
        if (!src) continue;
        add(tab, isFilm && ['video', 'uv', 'seria'].indexOf(kind(src)) !== -1 ? 1 : null, null, src);
      }
    });

    if (!episodes.length && player.querySelector('iframe, script')) {
      throw new DoramyError('PARSE', 'Плеер есть, но ни одного адреса не разобрано: ' + id);
    }
    return episodes;
  }

  function isChallenge(html) {
    return html.indexOf('get_jhash') !== -1 ||
      (html.indexOf('__js_p_') !== -1 && html.indexOf('<article') === -1);
  }

  // ---------- клиент ----------

  /**
   * @param {object} [options]
   * @param {Function} [options.fetch] своя реализация fetch (тесты, прокси)
   * @param {Function} [options.DOMParser] своя реализация DOMParser
   * @param {string} [options.baseUrl] по умолчанию https://doramy.club
   * @param {number} [options.minInterval] пауза между запросами, мс (по умолчанию 1000)
   * @param {number} [options.timeout] мс на запрос (по умолчанию 20000)
   * @param {number} [options.maxSearchPages] сколько страниц поиска читать (по умолчанию 5)
   * @param {string} [options.credentials] режим cookie для fetch (по умолчанию 'include')
   */
  function create(options) {
    const opt = options || {};
    const base = opt.baseUrl || BASE;
    const doFetch = opt.fetch || ((url, init) => fetch(url, init));
    const Parser = opt.DOMParser || (typeof DOMParser === 'function' ? DOMParser : null);
    const minInterval = opt.minInterval === undefined ? 1000 : opt.minInterval;
    const timeout = opt.timeout || 20000;
    const maxSearchPages = opt.maxSearchPages || 5;
    const credentials = opt.credentials || 'include';
    let queue = Promise.resolve();
    let nextAt = 0;

    /** Все запросы идут по очереди, не чаще одного за minInterval. */
    function waitTurn() {
      const turn = queue.then(() => new Promise((resolve) => {
        setTimeout(() => {
          nextAt = Date.now() + minInterval;
          resolve();
        }, Math.max(0, nextAt - Date.now()));
      }));
      queue = turn;
      return turn;
    }

    async function load(path) {
      await waitTurn();
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const init = { credentials: credentials };
      if (controller) init.signal = controller.signal;
      let timer;
      let response;
      let html;
      try {
        const expired = new Promise((resolve, reject) => {
          timer = setTimeout(() => {
            if (controller) controller.abort();
            reject(new Error('таймаут ' + timeout + ' мс'));
          }, timeout);
        });
        response = await Promise.race([doFetch(base + path, init), expired]);
        html = await Promise.race([response.text(), expired]);
      } catch (error) {
        throw new DoramyError('NETWORK', 'Запрос не выполнен (сеть, таймаут или CORS): ' + error.message);
      } finally {
        clearTimeout(timer);
      }
      const status = response.status;
      if (status === 429) {
        const header = response.headers && response.headers.get('retry-after');
        const seconds = /^\d+$/.test(header || '') ? Number(header)
          : Math.max(0, Math.ceil((Date.parse(header) - Date.now()) / 1000)) || 60;
        nextAt = Date.now() + seconds * 1000; // следующие запросы подождут
        throw new DoramyError('RATE_LIMIT', 'Слишком часто, подождите ' + seconds + ' с', { status: status, retryAfter: seconds });
      }
      if (isChallenge(html)) {
        throw new DoramyError('CHALLENGE', 'Сайт отдал страницу проверки браузера вместо содержимого', { status: status });
      }
      if (status === 404) throw new DoramyError('NOT_FOUND', 'Нет такой страницы: ' + path, { status: status });
      if (status === 401 || status === 403) throw new DoramyError('BLOCKED', 'Сайт отказал: HTTP ' + status, { status: status });
      if (status < 200 || status >= 300) throw new DoramyError('HTTP', 'HTTP ' + status, { status: status });
      return new Parser().parseFromString(html, 'text/html');
    }

    function titlePath(id) {
      if (!/^\d+-[^\/?#\s.]+$/.test(String(id))) {
        throw new DoramyError('BAD_ARGUMENT', 'Неверный id: ' + id);
      }
      return '/' + id + '.html';
    }

    return {
      /** Весь каталог постранично (главная сайта: сериалы и фильмы). */
      async latest(page) {
        const n = page === undefined ? 1 : Number(page);
        if (!Number.isInteger(n) || n < 1) throw new DoramyError('BAD_ARGUMENT', 'page должен быть целым от 1');
        let doc;
        try {
          doc = await load(n === 1 ? '/' : '/page/' + n);
        } catch (error) {
          // За последней страницей сайт отвечает 404.
          if (n > 1 && error.code === 'NOT_FOUND') return { items: [], hasMore: false };
          throw error;
        }
        const list = parseList(doc, base);
        return { items: list.items, hasMore: list.hasMore };
      },

      /**
       * Поиск сайта (ищет не только по названию). hasMore всегда false; если результатов
       * больше maxSearchPages страниц, в ответе дополнительно есть truncated: true.
       */
      async search(query) {
        const q = clean(query);
        if (q.length < 3) throw new DoramyError('BAD_ARGUMENT', 'Сайт ищет от 3 символов');
        const items = [];
        const seen = new Set();
        let more = true;
        for (let page = 1; more && page <= maxSearchPages; page++) {
          const list = parseList(await load((page === 1 ? '/' : '/page/' + page) + '?s=' + encodeURIComponent(q)), base);
          for (const item of list.items) {
            if (!seen.has(item.id)) {
              seen.add(item.id);
              items.push(item);
            }
          }
          more = list.hasMore;
        }
        const result = { items: items, hasMore: false };
        if (more) result.truncated = true;
        return result;
      },

      /** Один Item со страницы тайтла. originalTitle там отсутствует (null). */
      async details(id) {
        const path = titlePath(id);
        return parseDetails(await load(path), id, base);
      },

      /** Серии: по вариантам в порядке сайта, внутри варианта по номерам. */
      async episodes(id) {
        const path = titlePath(id);
        return parseEpisodes(await load(path), id, base);
      }
    };
  }

  // ---------- адаптер zhe-player ----------

  function toItem(d) {
    return {
      id: d.id, title: d.title, originalTitle: d.originalTitle || '', poster: d.poster || '', year: d.year, type: d.type || '',
      description: d.description || '', genres: d.genres, rating: d.rating, votes: 0, seriesLabel: d.seriesLabel || '',
      category: d.type === 'фильм' ? 'film' : 'doramy'
    };
  }
  // варианты сайта («Озвучка», «Субтитры») — это озвучки одной серии
  function toEpisodes(list) {
    const byKey = new Map();
    for (const e of list) {
      const key = e.number === null ? 'all' : String(e.number);
      if (!byKey.has(key)) {
        byKey.set(key, { id: key, season: null, number: e.number, name: e.number === null ? 'Выбор серий в плеере' : e.number + ' серия', preview: '', thumbnails: '', skip: { opening: null, ending: null }, voices: [] });
      }
      const voices = byKey.get(key).voices;
      const same = voices.filter((v) => v.name === e.variant).length;
      const name = same ? e.variant + ' ' + (same + 1) : e.variant;
      voices.push({ id: name, name: name, streams: null, embedUrl: e.embedUrl });
    }
    return Array.from(byKey.values()).sort((a, b) => (a.number === null ? 1e9 : a.number) - (b.number === null ? 1e9 : b.number));
  }
  function adapter(options) {
    const client = create(options);
    return {
      id: 'doramy', name: 'Doramy.club', icon: '', apiVersion: 1, categories: ['doramy', 'film'], fullCatalog: false,
      latest: (page) => client.latest(page).then((r) => ({ items: r.items.map(toItem), hasMore: r.hasMore })),
      search: (query) => client.search(query).then((r) => r.items.map(toItem), (e) => { if (e.code === 'BAD_ARGUMENT') return []; throw e; }),
      details: (id) => client.details(id).then(toItem),
      episodes: (id) => client.episodes(id).then(toEpisodes)
    };
  }

  ZP.register(adapter());
  if (typeof module === 'object') module.exports = adapter;
})();
