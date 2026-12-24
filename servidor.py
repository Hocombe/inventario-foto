"""Servidor local de Inventario con Foto. Solo escucha en este ordenador."""
import http.server, os, sys, threading, webbrowser, traceback, pathlib
AQUI = pathlib.Path(__file__).resolve().parent; PUERTO = 5084
class M(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript', '.js': 'text/javascript', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json'}
    def __init__(s, *a, **k): super().__init__(*a, directory=str(AQUI/'app'), **k)
    def end_headers(s):
        s.send_header('Cross-Origin-Opener-Policy', 'same-origin'); s.send_header('Cross-Origin-Embedder-Policy', 'require-corp'); s.send_header('Cache-Control', 'no-cache'); super().end_headers()
    def do_POST(s):
        if s.path != '/api/cierre' or s.headers.get('X-Inventario') != '1': return s.send_error(404)
        s.send_response(204); s.end_headers(); threading.Thread(target=s.server.shutdown).start()
    def log_message(s, *a): pass
class Servidor(http.server.ThreadingHTTPServer):
    allow_reuse_address = False   # en Windows permitiría dos servidores a la vez
if __name__ == '__main__':
    url = f'http://localhost:{PUERTO}/'
    try:
        try: srv = Servidor(('127.0.0.1', PUERTO), M)
        except OSError: srv = None   # ya estaba abierta
        if '--sin-navegador' not in sys.argv: webbrowser.open(url)
        if srv: srv.serve_forever()
    except Exception: (AQUI/'registro.log').write_text(traceback.format_exc(), 'utf8')
