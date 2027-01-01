// The doing of it: what waits for a room and giving it one, connecting something new, and letting a Zigbee device in.
// The rules are in devices.mjs, connect.mjs and ours.mjs; who may ask is decided here.
import { HIDDEN } from './home.mjs';
import { broken, give, loose, pairs } from './devices.mjs';
import { GUIDE, answer, catalog, foundOf, present, search, wordsOf } from './connect.mjs';
import { OURS, oursOf, radioOf } from './ours.mjs';

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const short = (d) => ({ ...d, ours: oursOf(d.model)?.id ?? null });

export function joining({ ha, now, read, write, turn, moved, asLight, owner, hands, No, log }) {
  // ---------- waiting for a room ----------
  const look = async (fresh = true) => { const n = await now(fresh); return { ...n, ...loose(n.raw, n.file) }; };
  const one = (l, key) => [...l.waiting, ...l.older, ...l.hidden].find((d) => d.key === key), any = (l, key) => one(l, key) ?? l.settled.find((d) => d.key === key || d.all.includes(key));
  async function place(me, m) {
    hands(me);
    return turn(() => settle(m));
  }
  async function settle(m) {
    let l = await look(), d = any(l, m.device); if (!d) throw new No('not_found');
    // a relay that was taken for a lamp, and is not one after all: the lamp goes, and the relay is itself again
    const undo = d.parts.flatMap((p, n) => (p.as && m.parts?.[n]?.light === false ? [p.as] : []));
    if (undo.length) { for (const id of undo) await ha.rest('DELETE', `config/config_entries/entry/${id}`); await pause(600); l = await look(); const was = d; d = any(l, was.key); if (!d) throw new No('not_saved'); m = { ...m, parts: m.parts.map((p, n) => ({ ...p, id: d.parts[n]?.id ?? p.id })) }; }
    const g = give(d, m, l.raw, l.file); if (g.error) throw new No(g.error);
    if (l.hidden.includes(d)) await show(d, l, true);
    for (const a of g.asks) await ha.ask(a);
    const problems = []; for (const x of g.lights) await asLight(x).catch((e) => { log(`${x.entity_id} as a light:`, e.message); problems.push(x.entity_id); });
    if (g.file) await write('home', g.file);
    moved();
    // what is said is what Home Assistant answers, not what was asked of it
    let there = false; for (let i = 0; i < 12 && !there; i++) { const n = await look(); there = !one(n, d.key) || n.hidden.some((x) => x.key === d.key); if (!there) await pause(250); }
    if (!there) throw new No('not_saved');
    const { home, raw } = await now(true), ids = new Set(d.watch), mine = home.house.items.filter((i) => ids.has(i.id) || (d.device && (raw.entities.find((e) => e.entity_id === i.id)?.device_id === d.key)));
    return { room: g.room.area_id, name: g.room.name, things: mine.length, light: problems.length === 0 };
  }
  /** A new one in the place of one that broke: the old one's room, names and kind, and then its ids */
  async function instead(me, m) {
    hands(me);
    return turn(async () => {
      const l = await look(), d = one(l, m.device), old = l.settled.find((x) => x.key === m.old); if (!d || !old || Array.isArray(l.file.rooms) || !broken(d, [old], l.raw).length) throw new No('not_found');
      const r = await settle({ device: d.key, area: old.area, name: old.name, parts: d.parts.map((p, i) => ({ id: p.id, name: old.parts[i]?.name ?? '', light: old.parts[i]?.kind === 'light', area: old.parts[i]?.area ?? null })) });
      const { raw } = await now(true), ids = new Set(raw.entities.map((e) => e.entity_id)), rename = (entity_id, new_entity_id) => ha.ask({ type: 'config/entity_registry/update', entity_id, new_entity_id });
      for (const [was, fresh] of pairs(old.key, d.key, raw)) { let aside = `${was}_old`; for (let i = 2; ids.has(aside); i++) aside = `${was}_old_${i}`; ids.add(aside); await rename(was, aside); await rename(fresh, was); }
      await ha.ask({ type: 'config/device_registry/update', device_id: old.key, name_by_user: `${old.name} (הוחלף)` }); await show(old, l, false); moved(); return { ...r, was: old.name };
    });
  }
  /** on for a moment and back: which one is it? */
  async function blink(me, m) {
    hands(me); const l = await look(false), d = any(l, m.device), p = d?.parts.find((x) => x.id === m.part); if (!p || !['switch', 'light'].includes(p.kind) || oursOf(d.model)?.id === 'boiler') throw new No('not_found');
    await ha.call('homeassistant.toggle', { entity_id: p.id }); await pause(1500); await ha.call('homeassistant.toggle', { entity_id: p.id }); return {};
  }
  async function show(d, l, yes) {
    if (Array.isArray(l.file.rooms)) { const hide = (l.file.hide ?? []).filter((id) => !d.watch.includes(id)); await write('home', { ...l.file, hide: yes ? hide : [...hide, ...d.watch] }); return; }
    let id = l.raw.labels?.find((x) => x.name === HIDDEN)?.label_id; if (!id) { if (yes) return; id = (await ha.ask({ type: 'config/label_registry/create', name: HIDDEN, icon: 'mdi:eye-off-outline' })).label_id; }
    const was = d.device ? l.raw.devices.find((x) => x.id === d.key)?.labels ?? [] : l.raw.entities.find((x) => x.entity_id === d.key)?.labels ?? [], labels = yes ? was.filter((x) => x !== id) : [...new Set([...was, id])];
    await ha.ask(d.device ? { type: 'config/device_registry/update', device_id: d.key, labels } : { type: 'config/entity_registry/update', entity_id: d.key, labels });
  }
  const hide = (me, m) => { hands(me); return turn(async () => { const l = await look(), d = any(l, m.device); if (!d) throw new No('not_found'); await show(d, l, Boolean(m.show)); moved(); return {}; }); };

  // ---------- connecting ----------
  let all = null, allAt = 0; // what Home Assistant can connect to: the same until it is updated
  const makers = async () => { if (!all || Date.now() - allAt > 3600e3) { all = catalog(await ha.ask('integration/descriptions')); allAt = Date.now(); } return all; };
  const spoken = new Map();
  async function words(handler) {
    if (!spoken.has(handler)) {
      const get = async (language) => { const r = await Promise.all(['config', 'selector'].map((category) => ha.ask({ type: 'frontend/get_translations', language, category, integration: [handler] }).then((x) => x.resources, () => ({})))); return Object.assign({}, ...r); };
      const [he, en] = await Promise.all([get('he'), get('en')]); if (!Object.keys(en).length) return wordsOf(handler, he, en);
      if (spoken.size > 40) spoken.clear(); spoken.set(handler, wordsOf(handler, he, en));
    }
    return spoken.get(handler);
  }
  const flows = new Map(); // the ones open now: how the step was shown, and whether Spello began it
  const path = (id) => `config/config_entries/flow/${encodeURIComponent(id)}`;
  async function said(step, handler, mine, was) {
    const t = await words(handler), shown = present(step, handler, t), name = (await makers()).get(handler)?.name ?? handler;
    if (['form', 'menu', 'wait'].includes(shown.type)) flows.set(shown.flow, { handler, mine, shown, before: was ?? (await devicesNow()) });
    else { const f = flows.get(shown.flow); flows.delete(shown.flow); if (shown.type === 'beyond' && mine) await ha.rest('DELETE', path(shown.flow)).catch(() => {}); if (shown.type === 'done') return { ...shown, name, ...(await arrived(shown.entry, was ?? f?.before)) }; }
    return { ...shown, name, guide: shown.type === 'form' ? GUIDE[handler] ?? null : null };
  }
  const devicesNow = async () => new Set((await ha.ask('config/device_registry/list')).map((d) => d.id));
  /** the devices a new connection brought: they come a moment after it, and not always together */
  async function arrived(entry, before = new Set()) {
    let keys = [], still = 0;
    for (let i = 0; i < 40 && still < 4; i++) { await pause(400); const got = (await ha.ask('config/device_registry/list')).filter((d) => d.config_entries?.includes(entry) && d.entry_type !== 'service').map((d) => d.id); still = got.length && got.length === keys.length ? still + 1 : 0; keys = got; if (!got.length && i > 14) break; }
    const l = await look(), mine = (d) => keys.includes(d.key); moved();
    return { waiting: l.waiting.filter(mine).map((d) => d.key), placed: keys.filter((k) => l.raw.devices.find((d) => d.id === k)?.area_id).length, fresh: keys.filter((k) => !before.has(k)).length };
  }
  async function found() {
    const [list, names] = await Promise.all([ha.ask('config_entries/flow/progress').catch(() => []), makers()]), handlers = [...new Set(list.map((f) => f.handler))], titles = new Map();
    await Promise.all(handlers.map(async (h) => { titles.set(h, (await words(h)).flow); }));
    return foundOf(list, new Map([...names].map(([k, v]) => [k, v.name])), titles);
  }

  // ---------- letting a Zigbee device in ----------
  let until = 0;
  async function door(seconds) {
    const { raw } = await now(true), entries = await ha.ask('config_entries/get').catch(() => []), radio = radioOf(entries, raw.devices); if (!radio) throw new No('no_radio');
    if (radio === 'zha') await ha.ask({ type: 'zha/devices/permit', duration: seconds }); else await ha.call('mqtt.publish', null, { topic: 'zigbee2mqtt/bridge/request/permit_join', payload: JSON.stringify({ time: seconds }) });
    until = seconds ? Date.now() + seconds * 1000 : 0; return { until };
  }

  const words_ = {
    /** everything the screen opens with */
    async 'spello/add'(me) {
      hands(me); const runs = me.coded || me.access === 'owner', l = await look(), entries = runs ? await ha.ask('config_entries/get').catch(() => []) : [], st = new Map(l.raw.states.map((s) => [s.entity_id, s.state]));
      // ours that fell silent: joining one again brings it back to the room and the scenes it had
      const silent = l.raw.devices.filter((d) => oursOf(d.model) && (d.area_id || Array.isArray(l.file.rooms))).flatMap((d) => { const ids = l.home.house.items.filter((i) => l.raw.entities.find((e) => e.entity_id === i.id)?.device_id === d.id); return ids.length && ids.every((i) => st.get(i.id) === 'unavailable') ? [{ key: d.id, name: d.name_by_user ?? d.name, room: ids[0].area, ours: oursOf(d.model).id, watch: ids.map((i) => i.id) }] : []; });
      return { rooms: l.home.house.areas.filter((a) => a.code !== '_none').map((a) => ({ id: a.code, name: a.name, floor: a.floor })), waiting: l.waiting.map((d) => ({ ...short(d), instead: Array.isArray(l.file.rooms) ? [] : broken(d, l.settled, l.raw).map((x) => ({ key: x.key, name: x.name, room: l.home.house.areas.find((a) => a.code === x.area)?.name ?? '' })) })), older: l.older.map(short), hidden: l.hidden.map(short), stuck: l.stuck, silent, alone: Array.isArray(l.file.rooms),
        ...(runs ? { found: await found(), brands: search('', await makers()), ours: radioOf(entries, l.raw.devices) ? OURS.map(({ models: _m, ...o }) => o) : [], until: until > Date.now() ? until : 0 } : { found: [], brands: [], ours: [], until: 0 }) };
    },
    /** one device, by its own key or by anything in it: to give it another name or another room */
    async 'spello/device'(me, m) { hands(me); const l = await look(), d = any(l, m.device); if (!d) throw new No('not_found'); return { rooms: l.home.house.areas.filter((a) => a.code !== '_none').map((a) => ({ id: a.code, name: a.name, floor: a.floor })), device: { ...short(d), area: d.area ?? null, instead: [] } }; },
    'spello/device/place': place,
    'spello/device/instead': instead,
    'spello/device/blink': blink,
    'spello/device/hide': hide,
    async 'spello/add/search'(me, m) { owner(me); return search(String(m.q ?? '').slice(0, 60), await makers()); },
    async 'spello/add/start'(me, m) { owner(me); const all = await makers(); if (!all.has(m.handler)) throw new No('not_found'); const before = await devicesNow(); return said(await ha.rest('POST', 'config/config_entries/flow', { handler: m.handler, show_advanced_options: false }), m.handler, true, before); },
    /** one that Home Assistant found, or one that is waiting for something to happen outside */
    async 'spello/add/open'(me, m) {
      owner(me); const f = flows.get(m.flow), list = f ? null : await ha.ask('config_entries/flow/progress'), handler = f?.handler ?? list.find((x) => x.flow_id === m.flow)?.handler; if (!handler) throw new No('not_found');
      const before = f?.before ?? await devicesNow(), step = await ha.rest('GET', path(m.flow)); if (!step) { flows.delete(m.flow); throw new No('not_found'); } // some are connected by being opened
      return said(step, handler, f?.mine ?? false, before);
    },
    async 'spello/add/step'(me, m) {
      owner(me); const f = flows.get(m.flow); if (!f) throw new No('not_found');
      const body = f.shown.type === 'menu' ? { next_step_id: f.shown.options.find((o) => o.id === m.choice)?.id ?? f.shown.options[0]?.id } : answer(f.shown, m.answers ?? {});
      const step = await ha.rest('POST', path(m.flow), body); if (!step) { flows.delete(m.flow); throw new No('not_found'); }
      return said(step, f.handler, f.mine, f.before);
    },
    async 'spello/add/stop'(me, m) { owner(me); const f = flows.get(m.flow); flows.delete(m.flow); if (f?.mine) await ha.rest('DELETE', path(m.flow)).catch(() => {}); return {}; },
    /** not now, and do not ask again: Home Assistant remembers it */
    async 'spello/add/ignore'(me, m) { owner(me); await ha.ask({ type: 'config_entries/ignore_flow', flow_id: m.flow, title: String(m.name ?? '').slice(0, 80) || 'Spello' }); return {}; },
    async 'spello/join'(me, m) { owner(me); return door(m.on ? 120 : 0); },
  };
  /** how many wait for a room, and whether that is everything the app has no room for */
  const count = async () => { const l = await look(false); return { waiting: l.waiting.length, all: l.stuck.length === 0 && !l.hidden.length }; };
  return { words: words_, count };
}
