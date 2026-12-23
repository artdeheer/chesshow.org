"""Start the site on http://localhost:8000. Tells the browser not to keep old versions of the files."""
import functools, http.server, pathlib, sys
class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()
    def log_message(self, *a): pass
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
print(f'chesshow is running on http://localhost:{port} (stop with ctrl+c)')
http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(Handler, directory=pathlib.Path(__file__).parent)).serve_forever()
