# Önbelleksiz yerel geliştirme sunucusu + harita API'si:  python3 tools/serve.py [port]
#   GET    /api/maps          → kayıtlı haritaların listesi (maps/*.json)
#   PUT    /api/maps/<id>     → haritayı maps/<id>.json olarak kaydet
#   DELETE /api/maps/<id>     → haritayı maps/.trash/ klasörüne taşı (kalıcı silme yok)
import http.server, sys, functools, os, json, re, time

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
maps_dir = os.path.join(root, 'maps')
os.makedirs(maps_dir, exist_ok=True)
ID_RE = re.compile(r'^[a-z0-9][a-z0-9_-]{0,63}$')
MAX_BYTES = 25 * 1024 * 1024


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _map_id(self):
        path = self.path.split('?')[0]
        if not path.startswith('/api/maps/'):
            return None
        mid = path[len('/api/maps/'):]
        return mid if ID_RE.match(mid) else ''

    def do_GET(self):
        if self.path.split('?')[0] == '/api/maps':
            out = []
            for name in sorted(os.listdir(maps_dir)):
                if not name.endswith('.json'):
                    continue
                try:
                    with open(os.path.join(maps_dir, name), encoding='utf-8') as f:
                        j = json.load(f)
                    if j.get('format') != 'derinlik-map':
                        continue
                    out.append({'id': j.get('id'), 'name': j.get('name'), 'kind': j.get('kind'),
                                'size': j.get('size'), 'updated': j.get('updated'), 'region': j.get('region')})
                except Exception:
                    continue
            return self._json(200, out)
        return super().do_GET()

    def do_PUT(self):
        mid = self._map_id()
        if not mid:
            return self._json(400, {'error': 'geçersiz harita kimliği'})
        n = int(self.headers.get('Content-Length') or 0)
        if n <= 0 or n > MAX_BYTES:
            return self._json(413, {'error': 'boyut geçersiz'})
        try:
            j = json.loads(self.rfile.read(n).decode('utf-8'))
        except Exception:
            return self._json(400, {'error': 'JSON okunamadı'})
        if j.get('format') != 'derinlik-map' or j.get('id') != mid:
            return self._json(400, {'error': 'format ya da kimlik uyuşmuyor'})
        path = os.path.join(maps_dir, mid + '.json')
        tmp = path + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as f:
            json.dump(j, f, ensure_ascii=False)
        os.replace(tmp, path)
        return self._json(200, {'ok': True, 'id': mid})

    def do_DELETE(self):
        mid = self._map_id()
        path = os.path.join(maps_dir, (mid or '') + '.json')
        if not mid or not os.path.exists(path):
            return self._json(404, {'error': 'bulunamadı'})
        trash = os.path.join(maps_dir, '.trash')
        os.makedirs(trash, exist_ok=True)
        os.replace(path, os.path.join(trash, '%s-%d.json' % (mid, int(time.time()))))
        return self._json(200, {'ok': True})


port = int(sys.argv[1]) if len(sys.argv) > 1 else 8123
http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(Handler, directory=root)).serve_forever()
