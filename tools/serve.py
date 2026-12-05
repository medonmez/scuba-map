# Yerel sunucu (önbelleksiz) + harita API'si. Yalnızca Python 3 standart kütüphanesi.
#
#   python3 tools/serve.py                 → http://localhost:8123 (port doluysa sıradaki boş port)
#   python3 tools/serve.py 9000 --open     → 9000 portu, tarayıcıyı da aç
#
#   GET    /api/maps          → kayıtlı haritaların listesi (maps/*.json)
#   POST   /api/auth          → ana şifreyi doğrula (X-Map-Password başlığı)
#   PUT    /api/maps/<id>     → haritayı maps/<id>.json olarak kaydet
#   DELETE /api/maps/<id>     → haritayı maps/.trash/ klasörüne taşı (kalıcı silme yok)
#
# Resmî haritalar ("official": true) korumalıdır: üzerine yazmak, silmek ya da bir haritayı
# resmî yapmak X-Map-Password başlığında ana şifreyi ister. Şifre kodda düz metin olarak durmaz
# (SHA-256 özeti); DERINLIK_MAP_PASSWORD ortam değişkeniyle değiştirilebilir.
import argparse, base64, functools, hashlib, http.server, json, math, os, re, socket, struct, sys, threading, time, urllib.parse, webbrowser

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
maps_dir = os.path.join(root, 'maps')
os.makedirs(maps_dir, exist_ok=True)
ID_RE = re.compile(r'^[a-z0-9][a-z0-9_-]{0,63}$')
MAX_BYTES = 25 * 1024 * 1024
DEFAULT_HASH = 'c978ac2d9f959d5c605b685d3005c7cc2f4b735d13b67e0f58a0e07ae7de39e3'
PASS_HASH = hashlib.sha256(os.environ['DERINLIK_MAP_PASSWORD'].encode()).hexdigest() if os.environ.get('DERINLIK_MAP_PASSWORD') else DEFAULT_HASH


def password_ok(value):
    # Boşluklar yok sayılır ("Erzincan 123" = "Erzincan123")
    pw = re.sub(r'\s+', '', value or '')
    return bool(pw) and hashlib.sha256(pw.encode('utf-8')).hexdigest() == PASS_HASH


def read_map(path):
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return None


def site_summary(j):
    w = j.get('water') or {}
    vis = round(float(w.get('visibility', 25)))
    temp = float(w.get('temp', 23))
    cur = w.get('current') or {}
    spd = float(cur.get('speed', 0))
    hdg = math.radians(float(cur.get('heading', 90)))
    cur_vec = [spd * math.sin(hdg), -spd * math.cos(hdg)]
    suit = '3mm' if temp >= 25 else ('5mm' if temp >= 19 else '7mm')
    depth_range = '—'
    try:
        hb = base64.b64decode(j.get('heights') or '')
        if len(hb) >= 2:
            vals = struct.unpack('<%dh' % (len(hb) // 2), hb)
            min_d = max(0, round(-max(vals) / 100.0))
            max_d = round(-min(vals) / 100.0)
            depth_range = '%d – %d m' % (min_d, max_d)
    except Exception:
        pass
    official = bool(j.get('official'))
    region = (j.get('region') or 'diger') if official else 'calisma'
    return {
        'name': j.get('name') or j.get('id'),
        'kind': j.get('kind') or 'Özel',
        'blurb': j.get('description') or 'Harita editöründe yapılmış özel dalış noktası.',
        'depthRange': depth_range,
        'visibility': vis,
        'temp': temp,
        'current': cur_vec,
        'suggestedSuit': suit,
        'region': region,
        'official': official,
        'shore': bool(j.get('entry')),
        'custom': True,
        'mapId': j.get('id'),
    }


def is_blocked_path(raw_path):
    path = urllib.parse.unquote((raw_path or '').split('?', 1)[0])
    parts = [p for p in path.split('/') if p]
    if any(p.startswith('.') or p == '..' for p in parts):
        return True
    if len(parts) >= 2 and parts[0] == 'maps' and parts[1] == 'kaynak':
        return True
    return False


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.js': 'text/javascript', '.mjs': 'text/javascript'}

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        super().end_headers()

    def log_message(self, fmt, *args):
        # Yalnızca hatalar ve harita API'si; statik dosya istekleri konsolu doldurmasın
        if '/api/' in (self.path or '') or (len(args) > 1 and str(args[1])[:1] in '45'):
            super().log_message(fmt, *args)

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

    def _authed(self):
        return password_ok(self.headers.get('X-Map-Password'))

    def do_HEAD(self):
        if is_blocked_path(self.path):
            self.send_error(404)
            return
        return super().do_HEAD()

    def do_GET(self):
        if self.path.split('?')[0] == '/api/maps':
            out = []
            for name in sorted(os.listdir(maps_dir)):
                if not name.endswith('.json'):
                    continue
                j = read_map(os.path.join(maps_dir, name))
                if not j or j.get('format') != 'derinlik-map':
                    continue
                out.append({'id': j.get('id'), 'name': j.get('name'), 'kind': j.get('kind'), 'size': j.get('size'),
                            'updated': j.get('updated'), 'region': j.get('region'), 'official': bool(j.get('official')),
                            'site': site_summary(j)})
            return self._json(200, out)
        if is_blocked_path(self.path):
            self.send_error(404)
            return
        return super().do_GET()

    def do_POST(self):
        if self.path.split('?')[0] == '/api/auth':
            return self._json(200, {'ok': True}) if self._authed() else self._json(403, {'error': 'şifre yanlış'})
        return self._json(404, {'error': 'bulunamadı'})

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
        old = read_map(path) if os.path.exists(path) else None
        if ((old and old.get('official')) or j.get('official')) and not self._authed():
            return self._json(403, {'error': 'resmî harita: ana şifre gerekli', 'locked': True})
        tmp = path + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as f:
            json.dump(j, f, ensure_ascii=False, separators=(',', ':'))
        os.replace(tmp, path)
        return self._json(200, {'ok': True, 'id': mid})

    def do_DELETE(self):
        mid = self._map_id()
        path = os.path.join(maps_dir, (mid or '') + '.json')
        if not mid or not os.path.exists(path):
            return self._json(404, {'error': 'bulunamadı'})
        old = read_map(path)
        if old and old.get('official') and not self._authed():
            return self._json(403, {'error': 'resmî harita: ana şifre gerekli', 'locked': True})
        trash = os.path.join(maps_dir, '.trash')
        os.makedirs(trash, exist_ok=True)
        os.replace(path, os.path.join(trash, '%s-%d.json' % (mid, int(time.time()))))
        return self._json(200, {'ok': True})


def free_port(host, start):
    for p in range(start, start + 20):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind((host, p))
                return p
            except OSError:
                continue
    sys.exit('Boş port bulunamadı (%d–%d).' % (start, start + 19))


def main():
    ap = argparse.ArgumentParser(description='Scuba Map yerel sunucusu')
    ap.add_argument('port', nargs='?', type=int, default=int(os.environ.get('PORT', 8123)))
    ap.add_argument('--open', action='store_true', help='tarayıcıda aç')
    ap.add_argument('--host', default='127.0.0.1', help='dinlenecek adres (ağdan erişim için 0.0.0.0)')
    a = ap.parse_args()
    port = free_port(a.host, a.port)
    srv = http.server.ThreadingHTTPServer((a.host, port), functools.partial(Handler, directory=root))
    url = 'http://localhost:%d/' % port
    print('Scuba Map çalışıyor → %s   (durdurmak için Ctrl+C)' % url, flush=True)
    if a.open:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print('\nSunucu durdu.')


if __name__ == '__main__':
    main()
