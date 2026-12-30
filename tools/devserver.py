# Локальный предпросмотр: файлы проекта и страницы сайтов, которые браузер сам не откроет (CORS).
# Только GET, только перечисленные страницы, только с этого компьютера.
import functools, http.server, os, re, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITES = {'animevost': 'https://animevost.org/', 'softbox': 'https://softboxdorama.com/',
         'lostfilms': 'https://lostfilms.fun/'}
PAGES = re.compile(r'^/_site/(?:(animevost)/|(softbox)/((?:doramy|filmy)/(?:page/\d+/)?|\d+-[a-z0-9_-]+\.html|engine/ajax/playlists\.php\?news_id=\d+&xfield=playlist)|'
                   r'(lostfilms)/((?:page/\d+/|\d+-[A-Za-z0-9_-]+\.html)?))$')


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if not self.path.startswith('/_site/'):
            return super().do_GET()
        match = PAGES.match(self.path)
        if not match:
            return self.send_error(404)
        try:
            url = SITES[match.group(1) or match.group(2) or match.group(4)] + (match.group(3) or match.group(5) or '')
            # честное имя клиента: под браузер не маскируемся
            request = urllib.request.Request(url, headers={'User-Agent': 'zhe-player-devserver/1.0'})
            with urllib.request.urlopen(request, timeout=30) as r:
                body = r.read()
        except OSError:
            return self.send_error(502)
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


http.server.ThreadingHTTPServer(('127.0.0.1', 8766), functools.partial(Handler, directory=ROOT)).serve_forever()
