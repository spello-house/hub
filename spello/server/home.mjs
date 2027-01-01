// The home, worked out from what Home Assistant already knows: its areas, devices and entities. Pure.
// The customer adds a device in Home Assistant, and it is in the app. home.json (docs: hub/README.md) only adds what
// Home Assistant cannot know: the plan of the house, the theme, what to hide, and which room is the entrance.
import { createHash } from 'node:crypto';
import { agentOf, energyOf, shabbatIds, vacuumOf } from './features.mjs';
import { drawPlan } from './plan.mjs';
import { PREFIX } from './scenes.mjs';

const OPERATE = { light: 'light', switch: 'switch', climate: 'climate', cover: 'cover', media_player: 'accessory', vacuum: 'accessory', fan: 'more', humidifier: 'more', water_heater: 'more', lock: 'more', valve: 'more', lawn_mower: 'more', siren: 'more', input_boolean: 'more', select: 'more', input_select: 'more', number: 'more', input_number: 'more', button: 'more', input_button: 'more', timer: 'more', todo: 'more' };
const GUARD = new Set(['motion', 'occupancy', 'door', 'window', 'opening', 'garage_door', 'smoke', 'gas', 'carbon_monoxide', 'moisture', 'safety', 'vibration', 'sound']);
const MEASURE = new Set(['temperature', 'humidity', 'carbon_dioxide', 'pm25', 'pm10', 'volatile_organic_compounds', 'aqi', 'illuminance', 'power', 'energy', 'water', 'gas', 'moisture']);
/** a gate or a garage is a door that happens to roll: "close all the shades" is not about it */
export const DOORS = new Set(['garage', 'gate', 'door']);
const WORD = { light: 'אור', switch: 'מתג', climate: 'מזגן', cover: 'תריס', media_player: 'מסך', vacuum: 'שואב', fan: 'מאוורר', lock: 'מנעול', camera: 'מצלמה', water_heater: 'דוד' };
/** Home Assistant's own helpers: in the app only when somebody gave them a room */
const HELPERS = /^(input_|timer$|todo$|select$|number$|button$)/;
export const NO_ROOM = 'עוד לא שויך לחדר';

/** a label of Home Assistant that keeps a device out of the app */
export const HIDDEN = 'לא מוצג ב-Spello';
/** where an entity belongs in the app, or null when it is not for a person */
export function place(domain, cls) {
  if (domain === 'cover' && DOORS.has(cls)) return 'more';
  if (OPERATE[domain]) return OPERATE[domain];
  if (domain === 'camera' || domain === 'alarm_control_panel') return 'security';
  if (domain === 'event' && cls === 'doorbell') return 'security';
  if (domain === 'binary_sensor' && GUARD.has(cls)) return 'security';
  if (domain === 'sensor' && MEASURE.has(cls)) return 'reading';
  return null;
}

/** A machine that none of the app's pictures fit (a washing machine, a printer): the one line of it a person would ask about */
export function mainWord(list) {
  const of = (test) => list.find((s) => s.entity_id.startsWith('sensor.') && test(s.attributes ?? {}));
  return of((a) => a.device_class === 'enum') ?? of((a) => !a.device_class && !a.unit_of_measurement && !a.state_class) ?? of((a) => a.unit_of_measurement) ?? list.find((s) => s.entity_id.startsWith('binary_sensor.')) ?? null;
}

/** "Living room ceiling" inside the living room is "ceiling" */
export function shortName(full, area, fallback) {
  const f = String(full ?? '').trim();
  if (!area || !f) return f || fallback;
  const low = f.toLowerCase(), a = area.toLowerCase();
  if (low === a) return fallback;
  const edge = /^[\s:·,-]+|[\s:·,-]+$/g;
  if (low.startsWith(a + ' ')) return f.slice(a.length).replace(edge, '') || fallback;
  if (low.endsWith(' ' + a)) return f.slice(0, -a.length).replace(edge, '') || fallback;
  return f;
}

const guess = (areas, words) => areas.find((a) => words.some((w) => a.name.toLowerCase().includes(w)))?.area_id ?? null;

/** Rooms that were written for Spello alone (setup.mjs, keep: "spello"): Home Assistant is read as if it had them, and is not
 *  told. For a home that already runs, whose owner does not want it touched. What the file does not place stays out. */
export function overlay({ entities = [], states = [], ...raw }, file) {
  const at = new Map(), lamp = new Set();
  for (const r of file.rooms) for (const d of r.devices ?? []) { at.set(d.id, r.id); if (d.as === 'light') lamp.add(d.id); }
  const known = new Map(entities.map((e) => [e.entity_id, e])), floors = [...new Set(file.rooms.map((r) => r.floor).filter(Boolean))];
  return {
    raw: { ...raw, floors: floors.map((name, i) => ({ floor_id: `f${i}`, name, level: i })), areas: file.rooms.map((r) => ({ area_id: r.id, name: r.name, floor_id: r.floor ? `f${floors.indexOf(r.floor)}` : null })), states,
      entities: [...entities.map((e) => (at.has(e.entity_id) ? { ...e, area_id: at.get(e.entity_id), hidden_by: null, entity_category: null } : { ...e, area_id: null })), ...[...at].filter(([id]) => !known.has(id)).map(([id, area_id]) => ({ entity_id: id, area_id }))] },
    file: { ...file, lamp, placed: at, names: { ...file.names, ...Object.fromEntries(file.rooms.flatMap((r) => (r.devices ?? []).filter((d) => d.name).map((d) => [d.id, d.name]))) } },
  };
}

export function buildHome(raw, own = {}) {
  const { raw: from, file } = Array.isArray(own.rooms) ? overlay(raw, own) : { raw, file: own };
  const { floors = [], areas = [], devices = [], entities = [], states = [], config = {}, prefs = null, shabbat = null, labels = [] } = from;
  const out = labels.find((l) => l.name === HIDDEN)?.label_id ?? null;
  const hide = new Set(file.hide ?? []), names = file.names ?? {}, outdoor = new Set(file.outdoor ?? []);
  const areaOf = new Map(areas.map((a) => [a.area_id, a])), device = new Map(devices.map((d) => [d.id, d])), reg = new Map(entities.map((e) => [e.entity_id, e]));
  const floorName = new Map(floors.map((f) => [f.floor_id, f.name]));
  const level = new Map(floors.map((f) => [f.floor_id, f.level ?? 0]));
  const sorted = [...areas].sort((a, b) => (level.get(a.floor_id) ?? 0) - (level.get(b.floor_id) ?? 0));

  // a device's battery, for the detectors
  const battery = new Map();
  for (const s of states) if (s.entity_id.startsWith('sensor.') && s.attributes?.device_class === 'battery') { const d = reg.get(s.entity_id)?.device_id; if (d && !battery.has(d)) battery.set(d, s.entity_id); }

  // a device that is one thing to a person is called by its own name, whatever its parts are called
  const visible = (id) => { const e = reg.get(id); return !(hide.has(id) || e?.hidden_by || e?.disabled_by || e?.entity_category || (out && (e?.labels?.includes(out) || device.get(e?.device_id)?.labels?.includes(out)))); };
  const parts = new Map(), placedDevice = new Map();
  for (const s of states) {
    const e = reg.get(s.entity_id), d = e?.device_id; if (!d || !visible(s.entity_id)) continue;
    const cat = place(s.entity_id.split('.')[0], s.attributes?.device_class);
    if (cat && !['reading', 'security'].includes(cat)) parts.set(d, (parts.get(d) ?? 0) + 1);
    const g = placedDevice.get(d) ?? { any: false, list: [] }; g.any ||= Boolean(cat); g.list.push(s); placedDevice.set(d, g);
  }
  const words = new Set([...placedDevice].flatMap(([d, g]) => (!g.any && (device.get(d)?.area_id || g.list.some((s) => reg.get(s.entity_id)?.area_id)) && device.get(d)?.entry_type !== 'service' ? [mainWord(g.list)?.entity_id] : [])).filter(Boolean));
  const named = (id, e, d, cat) => names[id] ?? (e?.name || null) ?? (d?.name_by_user && ((parts.get(d.id) === 1 && !['reading', 'security'].includes(cat)) || id.startsWith('event.')) ? d.name_by_user : null);

  const items = [], routines = [], mapping = {}, models = {};
  let loose = false;
  for (const s of [...states].sort((a, b) => a.entity_id.localeCompare(b.entity_id))) {
    const id = s.entity_id, domain = id.split('.')[0], e = reg.get(id);
    if (!visible(id)) continue;
    const full = names[id] ?? (e?.name || null) ?? s.attributes?.friendly_name ?? id;
    if (domain === 'script' || domain === 'scene') { if (!(domain === 'script' && String(e?.unique_id ?? '').startsWith(PREFIX)) && (!file.routines || file.routines.includes(id))) routines.push({ entity_id: id, name: full }); continue; } // the app's own scenes are in it already
    if (file.placed && !file.placed.has(id)) continue;
    const cat = file.lamp?.has(id) ? 'light' : place(domain, s.attributes?.device_class) ?? (words.has(id) ? 'reading' : null);
    if (!cat) continue;
    const d = e?.device_id ? device.get(e.device_id) : undefined;
    const area = areaOf.get(e?.area_id ?? d?.area_id ?? '');
    if (!area) { if (HELPERS.test(domain) || (cat === 'reading' && !e?.device_id)) continue; loose = true; } // a figure with no device is a sum somebody keeps, not a thing that waits for a room
    items.push({ id, code: id, name: names[id] ?? shortName(named(id, e, d, cat) ?? (words.has(id) ? d?.name_by_user ?? d?.name ?? full : full), area?.name, WORD[domain] ?? full), cat, area: area?.name ?? NO_ROOM, battery: e?.device_id ? battery.get(e.device_id) ?? null : null });
    mapping[id] = { entity_id: id, status: 'exists', verified: 'home-assistant', source: 'home-assistant' };
    if (domain === 'camera' && d?.model) models[id] = d.model;
  }
  const rooms = sorted.map((a) => ({ code: a.area_id, name: a.name, floor: floorName.get(a.floor_id) ?? '', kind: outdoor.has(a.area_id) ? 'out' : 'in' }));
  if (loose) rooms.push({ code: '_none', name: NO_ROOM, floor: '', kind: 'in' });

  const home = {
    name: file.name ?? config.location_name ?? '', theme: file.theme ?? null, plan: file.plan ?? null,
    roles: { entry: file.roles?.entry ?? guess(areas, ['כניסה', 'מבואה', 'entrance', 'entry', 'hall']), living: file.roles?.living ?? guess(areas, ['סלון', 'living']) },
    house: { areas: rooms, items }, mapping: { items: mapping }, routines, devices: { models },
    energy: energyOf({ entities, devices, states, prefs }, file.energy), vacuum: vacuumOf({ entities, areas, states }, file.vacuum), agent: agentOf(states, file.agent), shabbat: shabbatIds(states).length ? shabbat : null,
    clock: { time_zone: config.time_zone ?? null, latitude: config.latitude ?? null, longitude: config.longitude ?? null },
  };
  if (!home.plan && file.layout) home.plan = drawPlan(file.layout, home);
  if (home.plan) home.plan = { ...home.plan, alarm: home.plan.alarm ?? items.find((i) => i.id.startsWith('alarm_control_panel.'))?.id };
  return { ...home, rev: createHash('sha1').update(JSON.stringify(home)).digest('hex').slice(0, 12) };
}
