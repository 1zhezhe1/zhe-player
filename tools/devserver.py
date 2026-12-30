# Локальный предпросмотр: файлы проекта и страницы animevost.org, которые браузер сам не откроет (CORS).
# Только GET, только этот сайт, только с этого компьютера.
import functools, http.server, os, re, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGES = re.compile(r'^/_site/animevost/(ongoing/(page/\d+/)?)?$')  # главная и онгоинги, больше ничего


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if not self.path.startswith('/_site/'):
            return super().do_GET()
        if not PAGES.match(self.path):
            return self.send_error(404)
        try:
            url = 'https://animevost.org/' + self.path[len('/_site/animevost/'):]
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
