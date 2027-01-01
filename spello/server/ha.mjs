// The hub's line to Home Assistant: one connection it holds for itself, and a fresh one for every screen that opens.
import { WebSocket } from 'ws';

export function line({ url, token, log, onUp, onMoved }) {
  const rest = url.replace(/^ws/, 'http').replace(/\/api\/websocket$/, '/api').replace(/\/core\/websocket$/, '/core/api');
  let ha = null, version = null, wait = 1000;

  /** a socket to Home Assistant, past its greeting */
  const dial = () => new Promise((ok, no) => {
    const ws = new WebSocket(url, { maxPayload: 64 * 1024 * 1024 });
    const t = setTimeout(() => { ws.terminate(); no(new Error('Home Assistant did not answer')); }, 10000);
    ws.on('error', (e) => { clearTimeout(t); no(e); });
    ws.on('close', () => { clearTimeout(t); no(new Error('closed')); });
    ws.on('message', function hello(raw) {
      const m = JSON.parse(raw);
      if (m.type === 'auth_required') ws.send(JSON.stringify({ type: 'auth', access_token: token }));
      else if (m.type === 'auth_ok') { clearTimeout(t); ws.off('message', hello); ok({ ws, version: m.ha_version }); }
      else { clearTimeout(t); ws.close(); no(new Error('Home Assistant refused the token')); }
    });
  });
  const again = () => { setTimeout(hold, wait); wait = Math.min(wait * 2, 15000); };
  async function hold() {
    try {
      const d = await dial(); wait = 1000; version = d.version;
      let n = 0; const asks = new Map(), feeds = new Map();
      d.ws.on('message', (raw) => {
        for (const m of [JSON.parse(raw)].flat()) {
          if (m.type === 'event') { feeds.get(m.id)?.(m.event); continue; }
          const a = asks.get(m.id); if (!a) continue;
          asks.delete(m.id); clearTimeout(a.t);
          if (m.type === 'pong' || m.success) a.ok(m.result); else a.no(Object.assign(new Error(m.error?.message ?? 'refused'), { code: m.error?.code }));
        }
      });
      const say = (msg, feed, patience = 30000) => new Promise((ok, no) => { const id = ++n; if (feed) feeds.set(id, feed); asks.set(id, { ok: (r) => ok(feed ? id : r), no, t: setTimeout(() => { asks.delete(id); no(new Error(`no answer to ${msg.type}`)); }, patience) }); d.ws.send(JSON.stringify({ ...msg, id })); });
      ha = { say, drop: (id) => { feeds.delete(id); return say({ type: 'unsubscribe_events', subscription: id }).catch(() => {}); } };
      const beat = setInterval(() => ha?.say({ type: 'ping' }).catch(() => d.ws.terminate()), 30000);
      d.ws.on('close', () => { clearInterval(beat); ha = null; for (const a of asks.values()) { clearTimeout(a.t); a.no(new Error('closed')); } again(); });
      log('connected to Home Assistant', version);
      for (const event_type of ['area_registry_updated', 'floor_registry_updated', 'device_registry_updated', 'entity_registry_updated']) await say({ type: 'subscribe_events', event_type }, () => onMoved());
      // a scene or its hour changed in Home Assistant's own editor: it says so by loading them again
      for (const domain of ['script', 'automation']) await say({ type: 'subscribe_trigger', trigger: { platform: 'event', event_type: 'call_service', event_data: { domain, service: 'reload' } } }, () => onMoved()).catch((e) => log('not told of changes to', domain, e.message));
      onUp();
    } catch (e) { log('waiting for Home Assistant:', e.message); if (!ha) again(); }
  }
  const up = () => { if (!ha) throw new Error('not connected'); return ha; };
  return {
    dial, hold, get connected() { return Boolean(ha); }, get version() { return version; },
    ask: (msg, patience) => up().say(typeof msg === 'string' ? { type: msg } : msg, null, patience),
    call: (action, target, data = {}, patience = 60000) => { const [domain, service] = action.split('.'); return up().say({ type: 'call_service', domain, service, service_data: data, ...(target ? { target } : {}) }, null, patience); },
    /** how these things are now, without carrying the whole house over */
    async snap(ids) {
      if (!ids.length) return new Map();
      const h = up(); let got; const first = new Promise((ok, no) => { got = ok; setTimeout(() => no(new Error('no states')), 10000).unref(); });
      const id = await h.say({ type: 'subscribe_entities', entity_ids: ids }, (e) => got(e.a ?? {}));
      const a = await first; void h.drop(id);
      return new Map(Object.entries(a).map(([k, v]) => [k, { entity_id: k, state: v.s, attributes: v.a ?? {} }]));
    },
    async rest(method, path, body) {
      const r = await fetch(`${rest}/${path}`, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20000) });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`${method} ${path.split('/').slice(0, 2).join('/')}: ${r.status} ${(await r.text()).slice(0, 200)}`);
      return r.json().catch(() => ({}));
    },
  };
}
