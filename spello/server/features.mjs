// The parts of a home that not every home has: the sun on the roof, a robot that knows the rooms, Shabbat, an agent to talk
// to. Each is found from what Home Assistant already holds; a home without it does not hear about it. Pure.
const domain = (id) => id.split('.')[0];
const cls = (s) => s?.attributes?.device_class;

/** The production, from Home Assistant's own energy page (the panels chosen there), with what the inverter adds about itself. */
export function energyOf({ entities, devices, states, prefs }, file = {}) {
  const reg = new Map(entities.map((e) => [e.entity_id, e])), by = new Map(states.map((s) => [s.entity_id, s])), live = entities.filter((e) => !e.disabled_by && by.has(e.entity_id));
  const sun = prefs?.energy_sources?.find((s) => s.type === 'solar'), lifetime = file.lifetime ?? sun?.stat_energy_from ?? null;
  const roof = live.filter((e) => e.platform === 'solaredge_modbus_multi'), end = (x) => roof.find((e) => String(e.unique_id ?? '').endsWith(`_${x}`))?.entity_id ?? null;
  const dev = lifetime ? reg.get(lifetime)?.device_id : null, on = (d, c) => live.find((e) => d && e.device_id === d && domain(e.entity_id) === 'sensor' && cls(by.get(e.entity_id)) === c)?.entity_id ?? null;
  const power = file.power ?? sun?.stat_rate ?? on(dev, 'power') ?? end('ac_power');
  if (!power || !by.has(power)) return null;
  const inverter = reg.get(power)?.device_id ?? null, d = devices.find((x) => x.id === inverter), model = d?.model ?? null, kw = /SE(\d+(?:\.\d+)?)K/i.exec(model ?? '')?.[1];
  const taken = new Set([inverter]), consumers = [];
  const add = (p, energy, name) => { const id = reg.get(p)?.device_id ?? p; if (taken.has(id) || !by.has(p)) return; taken.add(id); const m = devices.find((x) => x.id === id); consumers.push({ id: String(id).slice(0, 8), name: name ?? m?.name_by_user ?? m?.name ?? by.get(p)?.attributes.friendly_name ?? p, kind: /tesla|wallbox|charger|מטען/i.test(`${m?.manufacturer ?? ''} ${m?.name ?? ''} ${name ?? ''}`) ? 'car' : 'appliance', power: p, energy: energy && by.has(energy) ? energy : null }); };
  for (const c of prefs?.device_consumption ?? []) { const p = c.stat_rate ?? on(reg.get(c.stat_consumption)?.device_id, 'power'); if (p) add(p, c.stat_consumption, c.name); }
  if (!consumers.length) for (const e of live) if (e.device_id && domain(e.entity_id) === 'sensor' && !e.entity_category && cls(by.get(e.entity_id)) === 'power') add(e.entity_id, on(e.device_id, 'energy'));
  return {
    agorot: Number(file.agorot) > 0 ? Number(file.agorot) : null,
    metered: Boolean(prefs?.energy_sources?.some((s) => s.type === 'grid')),
    capacityW: file.capacity_w ?? (kw ? Math.round(Number(kw) * 1000) : null), model,
    production: { power, lifetime: lifetime ?? end('ac_energy_kwh') ?? end('ac_energy'), today: file.today ?? live.find((e) => e.platform === 'utility_meter' && inverter && e.device_id === inverter)?.entity_id ?? null, dcPower: end('dc_power'), status: end('status'), temperature: end('temp_sink') ?? end('temperature'), frequency: end('ac_frequency'), voltages: ['ac_voltage_an', 'ac_voltage_bn', 'ac_voltage_cn'].map(end).filter(Boolean), dcVoltage: end('dc_voltage'), grid: end('grid_status_on_off') ?? end('grid_status'), problem: end('problem') },
    consumers: consumers.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, 'he') : a.kind === 'car' ? -1 : 1)).slice(0, 12),
  };
}

/** The robot's rooms: Home Assistant's own map of them to the rooms of the home, or a Dreame's segments through its integration. */
export function vacuumOf({ entities, areas, states }, file = {}) {
  const by = new Map(states.map((s) => [s.entity_id, s])), v = entities.find((e) => domain(e.entity_id) === 'vacuum' && !e.disabled_by && !e.hidden_by && by.has(e.entity_id));
  if (!v) return null;
  const own = entities.filter((e) => v.device_id && e.device_id === v.device_id && !e.disabled_by), tk = (dom, key) => own.find((e) => domain(e.entity_id) === dom && e.translation_key === key && !/_room_\d+_/.test(e.entity_id))?.entity_id ?? null;
  const map = v.options?.vacuum?.area_mapping ?? {}, name = new Map(areas.map((a) => [a.area_id, a.name]));
  let rooms = Object.entries(map).filter(([a, s]) => name.has(a) && s?.length).map(([a], i) => ({ segment: i + 1, area: name.get(a), areaId: a, name: name.get(a), nameEntity: null, visibility: null })), by_ = rooms.length ? 'home-assistant' : null;
  if (!rooms.length && v.platform === 'dreame_vacuum') {
    by_ = 'dreame';
    for (const e of own) {
      const m = /_room_(\d+)_name$/.exec(e.entity_id); if (!m || domain(e.entity_id) !== 'select') continue;
      const seg = Number(m[1]), vis = own.find((x) => x.entity_id === e.entity_id.replace(/_name$/, '_visibility'))?.entity_id ?? null;
      if ((file.hide ?? []).includes(seg)) continue;
      rooms.push({ segment: seg, area: file.rooms?.[seg] ?? null, areaId: null, name: null, nameEntity: e.entity_id, visibility: vis });
    }
    rooms.sort((a, b) => a.segment - b.segment);
  }
  if (!rooms.length && v.platform !== 'dreame_vacuum') return null; // start, pause and dock are on its card already
  const maintenance = ['main_brush', 'side_brush', 'filter', 'sensor_dirty', 'wheel_dirty', 'scale_inhibitor'].map((part) => ({ part, left: tk('sensor', `${part}_left`), days: tk('sensor', `${part}_time_left`) })).filter((m) => m.left);
  return { vacuum: v.entity_id, by: by_, rooms, maintenance, selects: { cleaningMode: tk('select', 'cleaning_mode'), suction: tk('select', 'suction_level'), genius: tk('select', 'cleangenius'), geniusMode: tk('select', 'cleangenius_mode') }, sensors: { currentRoom: tk('sensor', 'current_room'), progress: tk('sensor', 'cleaning_progress'), area: tk('sensor', 'cleaned_area'), minutes: tk('sensor', 'cleaning_time'), battery: tk('sensor', 'battery_level'), error: tk('sensor', 'error'), maintenanceDue: tk('binary_sensor', 'maintenance') } };
}

/** Shabbat, where Home Assistant runs one: its switch, and the automations and scripts that belong to it */
export const SHABBAT = 'input_boolean.shabbat_mode';
export const shabbatIds = (states) => (states.some((s) => s.entity_id === SHABBAT) ? states.filter((s) => ['automation', 'script'].includes(domain(s.entity_id)) && /shabbat|shbt|שבת/i.test(`${s.entity_id} ${s.attributes?.friendly_name ?? ''}`)).map((s) => s.entity_id) : []);

/** Who one can talk to: an agent somebody installed. Home Assistant's own built-in one answers in set phrases, and is offered only when asked for by name. */
export function agentOf(states, file) {
  const all = states.filter((s) => domain(s.entity_id) === 'conversation');
  const a = file?.id ? all.find((s) => s.entity_id === file.id) : all.find((s) => s.entity_id !== 'conversation.home_assistant');
  return a ? { id: a.entity_id, name: file?.name ?? 'העוזר של הבית' } : null;
}
