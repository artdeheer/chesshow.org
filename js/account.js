// The account page, and keeping what you reached the same in the account and in this browser. Without a login nothing here asks the server
// anything until you open the page. Saved as 'account': { id, version, mark }, mark tells whether something changed since the last time.
import * as remote from './remote.js';
import { KEYS, mark, merge, onlySettings, SETTINGS } from './sync.js';
import { esc, read, reloadAll } from './state.js';
import { addPage, here, show, say, messageLine, icon } from './ui.js';
import * as flashplay from './flashplay.js';

const NAMES = { lichess: 'Lichess', google: 'Google' };
const SAID = { ok: '', cancelled: 'You didn\'t log in.', expired: 'That took too long. Please try again.', failed: 'Logging in didn\'t work. Please try again.', taken: 'That login already belongs to another account.', second: 'This account already has a login of that kind.' };
let me = null, providers = null, state = 'saved', timer = 0, first = 0, busy = null, sure = false, seen = 0; // me: { name, logins }; state: 'saved' | 'saving' | 'offline' | 'big'
const meta = () => read('account'), raw = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const ask = async (path, method = 'GET', body, more) => { const r = await fetch('/api/' + path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body), ...more }); let d = null; try { d = await r.json(); } catch {} return { status: r.status, ok: r.ok, d }; };
const redraw = () => { if (here().name === 'account' && !document.activeElement?.closest?.('#panel input')) show(); };
const status = s => { state = s; const e = document.querySelector('#saved'); if (e) e.textContent = words(); };
const words = () => ({ saved: 'everything is saved in your account', saving: 'saving', offline: 'not saved in your account yet, it tries again by itself', big: 'your studies are too big to save in your account' })[state];

/* ---------- saving ---------- */
function here_() { const out = {}; for (const k of KEYS) { const v = k === 'settings' ? onlySettings(read(k)) : read(k); if (v != null && !(k === 'settings' && !Object.keys(v).length)) out[k] = v; } return out; } // what's in this browser
function put(data) { // and the other way round, also in the pages that are open
  for (const k of KEYS) if (k !== 'settings') raw(k, data[k]);
  const s = read('settings') || {}; SETTINGS.forEach(k => delete s[k]); raw('settings', { ...s, ...onlySettings(data.settings) });
  reloadAll(); if (here().name !== 'edit') show();
}
const known = (version, data) => raw('account', { id: me.id, version, mark: mark(data) });
const changed = () => { const m = meta(); return !!m && m.mark !== mark(here_()); };
// One at a time: a second call waits for the first.
function sync(hurry) { return busy = (busy || Promise.resolve()).then(() => once(hurry)).catch(() => status('offline')).finally(() => { busy = null; }); }
async function once(hurry) {
  clearTimeout(timer); timer = first = 0; if (!me) return; const m = meta();
  if (m?.id !== me.id || me.version !== m.version) { // the first time in this browser, or something was saved from another one
    const r = await ask('data'); if (!r.ok) throw 0; const mine = here_(), data = m && m.id !== me.id ? r.d.data : m && !changed() ? r.d.data : merge(mine, r.d.data); // another account's things are not mixed in
    if (mark(data) !== mark(mine)) put(data); known(r.d.version, r.d.data); me.version = r.d.version;
  }
  for (let i = 0; i < 4 && changed(); i++) {
    status('saving'); const data = here_(), body = { version: meta().version, data }, small = hurry && JSON.stringify(body).length < 6e4;
    const r = await ask('data', 'PUT', body, small ? { keepalive: true } : {});
    if (r.ok) { known(r.d.version, data); me.version = r.d.version; } else if (r.status === 409) { const all = merge(here_(), r.d.data); put(all); known(r.d.version, r.d.data); me.version = r.d.version; } // someone was ahead of us: put both together and try again
    else if (r.status === 401) { me = null; redraw(); return; } else if (r.status === 413) return status('big'); else throw 0;
  }
  status('saved');
}
remote.store.watch(k => { if (!me || !KEYS.includes(k)) return; status('saving'); first ||= Date.now(); clearTimeout(timer); timer = setTimeout(sync, Date.now() - first > 20000 ? 0 : 3000); }); // a moment after the last change, and at least every 20 seconds
document.addEventListener('visibilitychange', () => {
  if (!me) return; if (document.hidden) { if (changed()) sync(true); } else if (Date.now() - seen > 60000) hello(); // back from another device
});
addEventListener('online', () => { if (me) sync(); });

async function hello() {
  seen = Date.now(); const r = await ask('me').catch(() => null); if (!r?.ok || !r.d) { providers ??= []; if (me) status('offline'); return redraw(); }
  providers = r.d.providers; me = r.d.user && { ...r.d.user, version: r.d.version }; redraw(); if (me) await sync();
}
// When the site opens: take what a login brought along, and look whether someone is logged in.
export async function open() {
  const q = new URLSearchParams(location.search), back = q.get('login');
  const c = document.cookie.match(/(?:^|; )lichess=([^;]*)/); if (c) { document.cookie = 'lichess=; Path=/; Secure; Max-Age=0; SameSite=Strict'; try { const a = JSON.parse(decodeURIComponent(c[1])); if (typeof a.token === 'string' && typeof a.name === 'string') raw('lichess', { token: a.token, name: a.name, rating: +a.rating || undefined }); } catch {} }
  if (back != null) { history.replaceState(null, '', location.pathname + location.hash); if (SAID[back]) say(SAID[back]); }
  if (back != null || meta()) hello();
}

/* ---------- the page ---------- */
const button = (p, link) => `<a class="btn login ${link ? '' : 'chief'}" href="/api/login/${p}${link ? '?link=1' : ''}">${link ? 'add' : 'continue with'} ${NAMES[p]}</a>`;
const small = '<p class="soft"><a href="/privacy">privacy</a> · <a href="/terms">terms</a></p>';
function view() {
  if (!me) return `<h2>account</h2>${messageLine('err')}<p>Keep your studies, progress and records, and use them on every device.</p>
    ${providers == null ? '<p class="soft">one moment</p>' : providers.length ? `<div class="logins">${providers.map(p => button(p)).join('')}</div><p class="soft">You don't need an account to use Chesshow. We don't ask for your email address, and what you've done in this browser comes along.</p>` : '<p class="soft">Accounts don\'t work here right now. Everything is still saved in this browser.</p>'}${small}`;
  const more = providers.filter(p => !me.logins.some(l => l.provider === p));
  return `<h2>account</h2>${messageLine('err')}<label>your name<input id="myName" maxlength="24" autocomplete="off" placeholder="choose a name" value="${esc(me.name)}"></label>
    <p class="soft kept">${icon('check')}<span id="saved" role="status">${words()}</span></p>
    <div class="stack"><h3>you log in with</h3><ul class="learned">${me.logins.map(l => `<li><div class="flat"><span>${NAMES[l.provider] || esc(l.provider)}</span><span class="count">${esc(l.name)}</span></div></li>`).join('')}</ul>${more.map(p => button(p, true)).join('')}</div>
    <div class="row"><a class="btn" href="/api/export" download>download my data</a><button data-do="logout">log out</button><button class="danger" data-do="erase">${sure ? 'click again to delete everything' : 'delete account'}</button></div>${small}`;
}
let naming = 0;
addPage('account', {
  tab: 'account', panel: view, enter() { sure = false; if (!me) hello(); }, leave() { sure = false; },
  input(e) { if (e.id === 'myName') { clearTimeout(naming); const name = e.value.trim(); naming = setTimeout(async () => { if (name.length < 2 || !me) return; const r = await ask('me', 'POST', { name }).catch(() => null); if (r?.ok && me) me.name = r.d.name; else say('Your name couldn\'t be saved.'); }, 600); } },
  do: {
    async logout() {
      await sync(); if (!me) return show(); if (changed()) return say('Your last changes couldn\'t be saved yet. Try again when you\'re online.');
      const r = await ask('logout', 'POST').catch(() => null); if (!r?.ok) return say('Logging out didn\'t work. Try again when you\'re online.');
      me = null; raw('account', null); raw('lichess', null); flashplay.reset(); put({}); say('You\'re logged out. Everything is kept in your account.');
    },
    async erase() {
      if (!sure) { sure = true; return show(); } const r = await ask('me', 'DELETE').catch(() => null); if (!r?.ok) return say('That didn\'t work. Try again when you\'re online.');
      me = null; sure = false; raw('account', null); show(); say('Your account is deleted. What you did is still in this browser; you can erase it in the settings.');
    },
  },
});
