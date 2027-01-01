// The devices Home Assistant knows and nobody has given a room yet, a device at a time and not a sensor at a time; and what
// it takes to give them one. The room, the name and "this relay is a lamp" are written in Home Assistant, which is where
// they live. Only a home that asked for its Home Assistant to be left alone keeps them in Spello's own file. Pure.
import { HIDDEN, place } from './home.mjs';

/** integrations whose devices are not things in a room: the box itself, the phones, services */
const NOT_THINGS = new Set(['hassio', 'mobile_app', 'sun', 'backup', 'met', 'cloud', 'go2rtc', 'bluetooth', 'person', 'zone', 'hacs', 'radio_browser', 'google_translate', 'shopping_list', 'local_todo', 'jewish_calendar', 'energy', 'analytics', 'homeassistant', 'script', 'automation', 'scene', 'template_helper', 'assist_pipeline', 'matter_server']);
const HELPERS = /^(input_|timer$|todo$|script$|scene$|automation$|person$|zone$|sun$|update$|conversation$|tts$|stt$|wake_word$|ai_task$|tag$|counter$|schedule$|persistent_notification$|select$|number$|button$|text$|date$|time$|datetime$)/;
const SHOWN = { light: 'light', switch: 'switch', climate: 'climate', cover: 'cover', media_player: 'media', vacuum: 'vacuum', fan: 'fan', lock: 'lock', camera: 'camera', water_heater: 'heater', humidifier: 'fan', valve: 'valve', lawn_mower: 'vacuum', siren: 'siren', alarm_control_panel: 'alarm' };
const ORDER = ['light', 'switch', 'cover', 'climate', 'lock', 'vacuum', 'media', 'camera', 'heater', 'fan', 'valve', 'alarm', 'siren'];

/** @returns {{waiting: object[], older: object[], hidden: object[]}} */
export function loose(raw, file = {}) {
  const { devices = [], entities = [], states = [], labels = [] } = raw, out = labels.find((l) => l.name === HIDDEN)?.label_id ?? null;
  const alone = Array.isArray(file.rooms), placed = new Set(alone ? file.rooms.flatMap((r) => (r.devices ?? []).map((d) => d.id)) : []), hide = new Set(file.hide ?? []);
  const by = new Map(states.map((s) => [s.entity_id, s])), dev = new Map(devices.map((d) => [d.id, d])), group = new Map(), reg = new Set(entities.map((e) => e.entity_id));
  for (const e of entities) {
    const domain = e.entity_id.split('.')[0], d = dev.get(e.device_id);
    if (e.disabled_by || e.entity_category || NOT_THINGS.has(e.platform) || (e.hidden_by && e.hidden_by !== 'integration')) continue;
    if (!d && (HELPERS.test(domain) || !(SHOWN[domain] || (domain === 'binary_sensor' && place(domain, by.get(e.entity_id)?.attributes?.device_class))))) continue; // a figure with no device is somebody's sum, not a thing in a room
    if (d && (d.entry_type === 'service' || d.disabled_by)) continue;
    const key = d?.id ?? e.entity_id, g = group.get(key) ?? { d, list: [] }; g.list.push(e); group.set(key, g);
  }
  const waiting = [], older = [], hidden = [], settled = [];
  const room = (id) => (alone ? file.rooms.find((r) => (r.devices ?? []).some((x) => x.id === id)) : null), own = (id) => (alone ? file.rooms.flatMap((r) => r.devices ?? []).find((x) => x.id === id) : null);
  /** where a part is now, when that is not where its device is, and what it is called and taken for */
  const spot = (e, d) => (alone ? { area: room(e.entity_id)?.id ?? null, light: own(e.entity_id)?.as === 'light', ...(own(e.entity_id)?.name ? { name: own(e.entity_id).name } : {}) } : { area: d?.area_id && e.area_id !== d.area_id ? e.area_id ?? null : null, light: e.entity_id.startsWith('light.'), ...(e.platform === 'switch_as_x' ? { as: e.config_entry_id } : {}) });
  for (const [key, { d, list }] of group) {
    const away = Boolean(out && (d?.labels?.includes(out) || (!d && list[0].labels?.includes(out)))) || (alone && list.every((e) => hide.has(e.entity_id)));
    const there = alone ? list.some((e) => placed.has(e.entity_id)) : Boolean(d?.area_id) || list.every((e) => e.area_id);
    const seen = list.filter((e) => e.hidden_by !== 'integration'), parts = seen.flatMap((e) => { const domain = e.entity_id.split('.')[0], s = by.get(e.entity_id), kind = SHOWN[domain]; return kind && s ? [{ id: e.entity_id, kind, name: e.name === '' ? null : e.name ?? e.original_name ?? null, relay: domain === 'switch' && s.attributes?.device_class !== 'outlet', ...(there ? spot(e, d) : {}) }] : []; }).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.id.localeCompare(b.id, 'en', { numeric: true }));
    const senses = seen.filter((e) => place(e.entity_id.split('.')[0], by.get(e.entity_id)?.attributes?.device_class));
    if (!parts.length && !seen.some((e) => by.has(e.entity_id) && /^(sensor|binary_sensor|event|image)\./.test(e.entity_id))) continue;
    const cls = by.get(senses[0]?.entity_id)?.attributes?.device_class;
    const one = { key, device: Boolean(d), name: d?.name_by_user ?? d?.name ?? list[0].name ?? list[0].original_name ?? by.get(key)?.attributes?.friendly_name ?? key, maker: d?.manufacturer ?? null, model: d?.model ?? null, from: list[0].platform,
      kind: parts[0]?.kind ?? (senses.length ? 'sensor' : 'other'), cls: parts.length ? null : cls ?? null, parts, watch: seen.map((e) => e.entity_id), dead: seen.every((e) => ['unavailable', undefined].includes(by.get(e.entity_id)?.state)), at: Math.round((d?.created_at ?? list[0].created_at ?? 0) * 1000) };
    if (there) Object.assign(one, { area: alone ? room(list.find((e) => placed.has(e.entity_id)).entity_id).id : d?.area_id ?? list[0].area_id, all: list.map((e) => e.entity_id) }, alone && parts.length === 1 && own(parts[0].id)?.name ? { name: own(parts[0].id).name } : {});
    (away ? hidden : there ? settled : alone && one.at < (file.since ?? 0) ? older : waiting).push(one);
  }
  // known to Home Assistant by name only (written by hand, with no id of its own): it cannot be given a room there
  const stuck = alone ? [] : states.filter((s) => !reg.has(s.entity_id) && !HELPERS.test(s.entity_id.split('.')[0]) && !hide.has(s.entity_id) && SHOWN[s.entity_id.split('.')[0]]).map((s) => ({ key: s.entity_id, name: s.attributes?.friendly_name ?? s.entity_id }));
  const sort = (l) => l.sort((a, b) => b.at - a.at || a.name.localeCompare(b.name, 'he', { numeric: true }));
  return { waiting: sort(waiting), older: sort(older), hidden: sort(hidden), stuck, settled };
}

/** what somebody sent about one device, checked against what it is
 * @returns {{asks: object[], lights: object[], file?: object} | {error: string}} */
export function give(one, want, raw, file = {}) {
  const rooms = Array.isArray(file.rooms) ? file.rooms.map((r) => ({ area_id: r.id, name: r.name })) : raw.areas ?? [], room = rooms.find((a) => a.area_id === want.area);
  if (!room || (Array.isArray(want.parts) && want.parts.some((p) => p?.area && !rooms.some((a) => a.area_id === p.area)))) return { error: 'no_room' };
  const text = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, 60) : ''), name = text(want.name), sent = new Map((Array.isArray(want.parts) ? want.parts : []).filter((p) => p && typeof p === 'object').map((p) => [p.id, p]));
  const parts1 = one.parts.length > 1, parts = one.parts.map((p) => ({ ...p, was: p.area, say: text(sent.get(p.id)?.name), light: p.relay && Boolean(sent.get(p.id)?.light), area: parts1 && sent.get(p.id)?.area !== room.area_id ? sent.get(p.id)?.area ?? null : null })), many = parts.length > 1;
  if (Array.isArray(file.rooms)) {
    const mine = (parts.length ? parts : one.watch.map((id) => ({ id, say: '', light: false }))).map((p) => ({ id: p.id, ...((many ? p.say || p.name : name) ? { name: (many ? p.say || p.name : name) } : {}), ...(p.light ? { as: 'light' } : {}) }));
    const rest = parts.length ? one.watch.filter((id) => !parts.some((p) => p.id === id)).map((id) => ({ id })) : []; // what it senses goes with it
    return { room, asks: [], lights: [], file: { ...file, hide: (file.hide ?? []).filter((id) => !one.watch.includes(id)), rooms: file.rooms.map((x) => ({ ...x, ...(x.devices ? { devices: x.devices.filter((y) => !one.watch.includes(y.id)) } : {}) })).map((r) => { const here = [...mine.filter((m) => (parts.find((p) => p.id === m.id)?.area ?? room.area_id) === r.id), ...(r.id === room.area_id ? rest : [])]; return here.length ? { ...r, devices: [...(r.devices ?? []), ...here] } : r; }) } };
  }
  const asks = one.device ? [{ type: 'config/device_registry/update', device_id: one.key, area_id: room.area_id, ...(name && name !== one.name ? { name_by_user: name } : {}) }] : [{ type: 'config/entity_registry/update', entity_id: one.key, area_id: room.area_id, ...(name && name !== one.name ? { name } : {}) }];
  if (many) for (const p of parts) if ((p.say && p.say !== p.name) || (!p.light && p.area !== (p.was ?? null))) asks.push({ type: 'config/entity_registry/update', entity_id: p.id, ...(p.say && p.say !== p.name ? { name: p.say } : {}), ...(!p.light && p.area !== (p.was ?? null) ? { area_id: p.area } : {}) });
  // the one thing in the box goes by the name of the box: "table lamp", and not "table lamp Switch"
  else if (one.device && name && parts[0]?.name && !parts[0].light) asks.push({ type: 'config/entity_registry/update', entity_id: parts[0].id, name: '' });
  return { room, asks, lights: parts.filter((p) => p.light).map((p) => ({ entity_id: p.id, area: p.area ?? (one.device ? null : room.area_id), name: many ? p.say || null : one.device && name ? '' : null })) };
}

/**
 * A new device in the place of one that broke: what it is paired with, thing by thing. The new ones take the old ones' own
 * ids in Home Assistant, so a scene, an automation or a picture that spoke of the old one speaks of the new one.
 * @returns {[string, string][]} old id, new id
 */
export function pairs(old, fresh, raw) {
  const by = new Map(raw.states.map((s) => [s.entity_id, s])), of = (key) => raw.entities.filter((e) => e.device_id === key && !e.disabled_by), word = (e) => `${e.entity_id.split('.')[0]}|${e.original_device_class ?? by.get(e.entity_id)?.attributes?.device_class ?? ''}|${e.entity_category ?? ''}`;
  const free = of(fresh).sort((a, b) => a.entity_id.localeCompare(b.entity_id, 'en', { numeric: true }));
  return of(old).sort((a, b) => a.entity_id.localeCompare(b.entity_id, 'en', { numeric: true })).flatMap((e) => { const n = free.findIndex((x) => word(x) === word(e)); return n < 0 ? [] : [[e.entity_id, free.splice(n, 1)[0].entity_id]]; });
}
/** which of those that fell silent this one could stand in for: the same kind, with as many parts */
export const broken = (one, settled, raw) => { const st = new Map(raw.states.map((s) => [s.entity_id, s.state])), kind = (d) => d.parts.map((p) => (p.kind === 'switch' ? 'light' : p.kind)).sort().join() || `${d.kind}|${d.cls}`; return settled.filter((d) => d.device && d.watch.length > 0 && d.watch.every((id) => ['unavailable', undefined].includes(st.get(id))) && kind(d) === kind(one)); };
