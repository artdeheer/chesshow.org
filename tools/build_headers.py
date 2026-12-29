"""Run this before every commit. It does two things:
1. Gives every file a version (js/ui.js?v=1a2b3c4d, from what's in it), because browsers keep files for hours on chesshow.org. Without it
   visitors get a mix of old and new files after an update. The import map in index.html does this for files that ask for each other.
2. Writes _headers: what browsers may load on this site."""
import base64, hashlib, json, pathlib, re

root = pathlib.Path(__file__).parent.parent
files = sorted([*root.glob('js/*.js'), *root.glob('data/*.js'), *root.glob('data/*.json'), *root.glob('css/*.css'), root / 'vendor/chess.js'])
version = {f.relative_to(root).as_posix(): hashlib.sha256(f.read_bytes()).hexdigest()[:8] for f in files}
imports = json.dumps({'imports': {'./' + n: f'./{n}?v={v}' for n, v in version.items() if not n.endswith('.css')}}, separators=(',', ':'))
for page in root.glob('*.html'):
    old = text = page.read_text()
    text = re.sub(r'(<script type="importmap">).*?(</script>)', lambda m: m[1] + imports + m[2], text, flags=re.S)
    text = re.sub(r'(href|src)="((?:js|css|data|vendor)/[^"?]+)(?:\?v=\w+)?"', lambda m: f'{m[1]}="{m[2]}?v={version[m[2]]}"' if m[2] in version else m[0], text)
    if text != old: page.write_text(text)
scripts = re.findall(r'<script(?: type="importmap")?>(.*?)</script>', (root / 'index.html').read_text(), re.S)
hashes = ' '.join("'sha256-" + base64.b64encode(hashlib.sha256(s.encode()).digest()).decode() + "'" for s in scripts)
policy = '; '.join([
    "default-src 'none'", f"script-src 'self' 'wasm-unsafe-eval' {hashes}", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", 'font-src https://fonts.gstatic.com',
    "img-src 'self' data:", "connect-src 'self' https://lichess.org https://explorer.lichess.org https://api.chess.com", "worker-src 'self'", "form-action 'self'", "base-uri 'none'", "frame-ancestors 'none'"])
(root / '_headers').write_text(f'''/*
  Content-Security-Policy: {policy}
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  ! Link
''')
