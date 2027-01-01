// The Spello hub: serves the app, tells it what the home is, and passes its words to Home Assistant. Everything stays
// inside the house: no address outside it appears in this file, and none is needed.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { line } from './ha.mjs';
import { desk } from './desk.mjs';
import { allowed, narrow, refusal } from './gate.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const { SUPERVISOR_TOKEN, HA_TOKEN, HA_WS = 'ws://supervisor/core/websocket', PORT = '8099', WEB = resolve(here, '../web'), HOME_FILE = '/config/home.json', SPELLO_VERSION = 'dev' } = process.env;
const TOKEN = SUPERVISOR_TOKEN ?? HA_TOKEN;
const INGRESS = '172.30.32.2'; // the only address that may knock when Home Assistant's Supervisor runs us
const log = (...a) => console.log(new Date().toISOString(), ...a);

const watchers = new Set();
/** what changed for the screens that are open: each hears its own version of it. Somebody whose access moved starts over */
function tell(what, id) {
  for (const w of watchers) { if (what === 'people' && w.me.id === id) { w.client.close(4001, 'access'); continue; } book.news(w.me).then((event) => w.client.readyState === WebSocket.OPEN && w.client.send(JSON.stringify({ id: w.id, type: 'event', event }))).catch(() => {}); }
}
const ha = line({ url: HA_WS, token: TOKEN, log, onUp: () => book.up().catch((e) => log('starting up:', e.message)), onMoved: () => book.moved() });
const book = desk({ ha, homeFile: HOME_FILE, versions: { spello: SPELLO_VERSION }, tested: JSON.parse(readFileSync(join(here, 'tested.json'), 'utf8')), log, tell });

// Home Assistant's Supervisor signs people in and says who it is, in a header only it can set: it takes away whatever a
// browser put there, and only it may knock. Run by hand, next to a Home Assistant (HA_TOKEN), whoever is here is the owner.
const person = async (req) => { const id = req.headers['x-remote-user-id']; return !SUPERVISOR_TOKEN && !id ? { id: 'dev', name: null, access: 'owner' } : book.who(String(id ?? '')); };

// ---------- the pages ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.webm': 'video/webm', '.txt': 'text/plain; charset=utf-8' };
const SAFE = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  // the browser may talk to the house and to nothing else, whatever a script tries
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'",
};
const json = (res, code, body) => { res.writeHead(code, { ...SAFE, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
const stranger = (req) => Boolean(SUPERVISOR_TOKEN) && req.socket.remoteAddress?.replace('::ffff:', '') !== INGRESS;

const server = createServer(async (req, res) => {
  let path; try { path = decodeURIComponent(new URL(req.url, 'http://hub').pathname); } catch { res.writeHead(400); return res.end(); }
  if (path === '/health') return json(res, ha.connected ? 200 : 503, { spello: SPELLO_VERSION, home_assistant: ha.version, connected: ha.connected });
  if (stranger(req)) { res.writeHead(403); return res.end(); }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  if (path === '/api/home') { try { const me = await person(req); return json(res, 200, { ...(await book.view(me, true)).home, me: { name: me.name, access: me.access, code: await book.coded() }, spello: SPELLO_VERSION }); } catch (e) { log('home:', e.message); return json(res, 503, { error: 'home-assistant' }); } }
  const file = normalize(join(WEB, path === '/' ? 'index.html' : path));
  if (!file.startsWith(resolve(WEB) + sep)) { res.writeHead(403); return res.end(); }
  try {
    const s = await stat(file); if (!s.isFile()) throw new Error('not a file');
    const zip = /\bgzip\b/.test(req.headers['accept-encoding'] ?? '') ? await stat(`${file}.gz`).catch(() => null) : null;
    res.writeHead(200, { ...SAFE, 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Content-Length': (zip ?? s).size, 'Cache-Control': path.startsWith('/a/') ? 'private, max-age=31536000, immutable' : 'no-cache', ...(zip ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } : {}) });
    if (req.method === 'HEAD') return res.end();
    createReadStream(zip ? `${file}.gz` : file).on('error', () => res.destroy()).pipe(res);
  } catch { res.writeHead(404, SAFE); res.end(); }
});

// ---------- the conversation ----------
const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
server.on('upgrade', (req, socket, head) => {
  if (stranger(req) || new URL(req.url, 'http://hub').pathname !== '/api/ws') return socket.destroy();
  wss.handleUpgrade(req, socket, head, async (client) => {
    client.on('error', () => client.terminate());
    let up, me, who;
    try { me = await person(req); who = { access: me.access, ...(await book.view(me)) }; up = await ha.dial(); } catch { return client.close(1013, 'home-assistant'); }
    if (client.readyState !== WebSocket.OPEN) return up.ws.close();
    const say = (m) => { if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(m)); };
    const own = async (m) => {
      const w = m.type === 'spello/watch' ? { client, me, id: m.id } : null;
      try { if (w) { watchers.add(w); client.once('close', () => watchers.delete(w)); say({ id: m.id, type: 'result', success: true, result: null }); say({ id: m.id, type: 'event', event: await book.news(me) }); } else say({ id: m.id, type: 'result', success: true, result: await book.answer(me, m) }); }
      catch (e) { if (!e.code) log(`${m.type}:`, e.message); say(refusal(m, e.message, e.code ?? 'failed')); }
    };
    client.on('message', (raw) => {
      let m; try { m = JSON.parse(raw); } catch { return client.close(1003); }
      for (const one of Array.isArray(m) ? m : [m]) {
        if (typeof one?.type === 'string' && (one.type === 'spello/watch' || (one.type.startsWith('spello/') && book.has(one.type)))) { void own(one); continue; }
        const x = narrow(one, who);
        if (allowed(x, who)) { if (up.ws.readyState === WebSocket.OPEN) up.ws.send(JSON.stringify(x)); } else say(refusal(x));
      }
    });
    up.ws.on('message', (raw) => { if (client.readyState === WebSocket.OPEN) client.send(raw.toString()); });
    up.ws.on('close', () => client.close(1012)); client.on('close', () => up.ws.close());
    client.send(JSON.stringify({ type: 'auth_ok', ha_version: up.version }));
  });
});

if (!TOKEN) { log('no token for Home Assistant: run this as a Home Assistant app, or set HA_TOKEN'); process.exit(1); }
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(0));
server.listen(Number(PORT), () => { log(`Spello ${SPELLO_VERSION} on ${PORT}`); void ha.hold(); });
readFile('/data/options.json', 'utf8').then((t) => book.forgot(JSON.parse(t).reset_manager_code), () => {}).catch((e) => log('the code:', e.message));
