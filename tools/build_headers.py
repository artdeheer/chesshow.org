"""Writes _headers: what browsers may load on this site. Run it again after changing one of the small scripts inside index.html."""
import base64, hashlib, pathlib, re

root = pathlib.Path(__file__).parent.parent
scripts = re.findall(r'<script>(.*?)</script>', (root / 'index.html').read_text(), re.S)
hashes = ' '.join("'sha256-" + base64.b64encode(hashlib.sha256(s.encode()).digest()).decode() + "'" for s in scripts)
policy = '; '.join([
    "default-src 'none'", f"script-src 'self' 'wasm-unsafe-eval' {hashes}", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", 'font-src https://fonts.gstatic.com',
    "img-src 'self' data:", "connect-src 'self' https://lichess.org https://explorer.lichess.org https://api.chess.com", "worker-src 'self'", "form-action 'self'", "base-uri 'none'", "frame-ancestors 'none'"])
(root / '_headers').write_text(f'''/*
  Content-Security-Policy: {policy}
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
''')
