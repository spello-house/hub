// Setting a home up from one file: its floors, its rooms, which device is where and what it is called. First what would
// change, for a person to read; then the same list, done. Nothing is deleted. Pure: index.mjs carries it out.
const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

/** @returns {{steps: {say: string, ask?: object}[], problems: string[], file: object}} */
export function planSetup(want, { floors = [], areas = [], devices = [], entities = [], states = [] }, was = {}) {
  const steps = [], problems = [], know = new Set(states.map((s) => s.entity_id)), reg = new Map(entities.map((e) => [e.entity_id, e]));
  if (!want || typeof want !== 'object' || !Array.isArray(want.rooms)) return { steps, problems: ['בקובץ אין רשימת חדרים (rooms)'], file: was };
  for (const f of want.floors ?? []) if (!floors.some((x) => same(x.name, f.name))) steps.push({ say: `קומה חדשה: ${f.name}`, ask: { type: 'config/floor_registry/create', name: f.name, ...(Number.isInteger(f.level) ? { level: f.level } : {}) } });
  if (want.keep === 'spello') return alone(want, { know }, was);
  const claimed = new Map(), names = {};
  for (const r of want.rooms) {
    if (!r?.name) { problems.push('חדר בלי שם'); continue; }
    const a = areas.find((x) => same(x.name, r.name)), floor = r.floor && (want.floors ?? []).concat(floors).find((x) => same(x.name, r.floor));
    if (r.floor && !floor) problems.push(`${r.name}: אין קומה בשם ${r.floor}`);
    if (!a) steps.push({ say: `חדר חדש: ${r.name}`, ask: { type: 'config/area_registry/create', name: r.name, $floor: r.floor ?? null } });
    else if (floor && !same(floors.find((f) => f.floor_id === a.floor_id)?.name, r.floor)) steps.push({ say: `${r.name}: לקומה ${r.floor}`, ask: { type: 'config/area_registry/update', area_id: a.area_id, $floor: r.floor } });
    for (const raw of r.devices ?? []) {
      const d = typeof raw === 'string' ? { id: raw } : raw, dev = d.device && devices.find((x) => same(x.name_by_user ?? x.name, d.device));
      if (d.device && !dev) { problems.push(`${r.name}: אין מכשיר בשם ${d.device}`); continue; }
      if (d.id && !know.has(d.id) && !reg.has(d.id)) { problems.push(`${r.name}: אין ${d.id}`); continue; }
      const key = dev?.id ?? d.id; if (!key) continue;
      if (claimed.has(key)) { problems.push(`${d.device ?? d.id} מופיע גם ב${claimed.get(key)} וגם ב${r.name}`); continue; } claimed.set(key, r.name);
      if (dev) { if (dev.area_id !== a?.area_id || !a) steps.push({ say: `${d.device} עובר ל${r.name}`, ask: { type: 'config/device_registry/update', device_id: dev.id, $area: r.name } }); }
      else if (reg.has(d.id)) {
        const e = reg.get(d.id), at = e.area_id ?? devices.find((x) => x.id === e.device_id)?.area_id;
        if (!a || at !== a.area_id) steps.push({ say: `${d.name ?? d.id} עובר ל${r.name}`, ask: { type: 'config/entity_registry/update', entity_id: d.id, $area: r.name } });
        if (d.name && e.name !== d.name) steps.push({ say: `${d.id} ייקרא ${d.name}`, ask: { type: 'config/entity_registry/update', entity_id: d.id, name: d.name } });
      } else { if (d.name) names[d.id] = d.name; problems.push(`${d.id}: Home Assistant לא יודע לשייך אותו לחדר (אין לו מזהה קבוע)`); }
      if (d.as === 'light' && d.id?.startsWith('switch.') && reg.get(d.id)?.hidden_by !== 'integration') steps.push({ say: `${d.name ?? d.id} יוצג כאור`, ask: { type: '$light', entity_id: d.id, $area: r.name, name: d.name ?? null } });
    }
  }
  const { rooms: _r, floors: _f, doors, at, ...rest } = want, drawn = want.rooms.filter((r) => Array.isArray(r.at));
  const layout = drawn.length ? { rooms: drawn.map(({ name, at: box, floor: _x, surface, open, things, out, windows }) => ({ $area: name, at: box, ...(surface ? { floor: surface } : {}), ...(open ? { open } : {}), ...(things ? { things } : {}), ...(out !== undefined ? { out } : {}), ...(windows !== undefined ? { windows } : {}) })), ...(doors ? { doors: doors.map((d) => d.map((n) => (n ? { $area: n } : null))) } : {}), ...(at ? { at } : {}) } : was.layout;
  const outdoor = want.rooms.filter((r) => r.out).map((r) => ({ $area: r.name }));
  const roles = Object.fromEntries(Object.entries(rest.roles ?? {}).map(([k, v]) => [k, { $area: v }]));
  const { plan: _p, ...kept } = was; // a new drawing takes the place of the old one
  return { steps, problems, file: { ...(drawn.length ? kept : was), ...rest, ...(Object.keys(names).length ? { names: { ...was.names, ...names } } : {}), ...(layout ? { layout } : {}), ...(outdoor.length ? { outdoor } : {}), ...(Object.keys(roles).length ? { roles } : {}) } };
}
/** a home written for Spello alone: nothing is asked of Home Assistant, so there are no steps, only a file */
function alone({ keep: _k, floors: _f, rooms, doors, at, plan, roles, ...rest }, { know }, was) {
  const problems = [], id = new Map(rooms.map((r, i) => [r.name, `r${i + 1}`])), seen = new Set(), room = (n) => id.get(n) ?? null;
  const own = rooms.map((r) => ({ id: room(r.name), name: r.name, ...(r.floor ? { floor: r.floor } : {}), devices: (r.devices ?? []).map((d) => (typeof d === 'string' ? { id: d } : d)).filter((d) => {
    if (!know.has(d.id)) { problems.push(`${r.name}: אין ${d.id}`); return false; } if (seen.has(d.id)) { problems.push(`${d.id} מופיע בשני חדרים`); return false; } seen.add(d.id); return true;
  }) }));
  const drawn = rooms.filter((r) => Array.isArray(r.at)), { plan: _p, layout: _l, names: _n, rooms: _r, ...kept } = was;
  const layout = !plan && drawn.length ? { rooms: drawn.map(({ name, at: box, surface, open, things, out, windows }) => ({ area: room(name), at: box, ...(surface ? { floor: surface } : {}), ...(open ? { open } : {}), ...(things ? { things } : {}), ...(out !== undefined ? { out } : {}), ...(windows !== undefined ? { windows } : {}) })), ...(doors ? { doors: doors.map((d) => d.map((n) => (n ? room(n) : null))) } : {}), ...(at ? { at } : {}) } : null;
  return { steps: [], problems, alone: true, file: { ...kept, ...rest, rooms: own, outdoor: rooms.filter((r) => r.out).map((r) => room(r.name)), roles: Object.fromEntries(Object.entries(roles ?? {}).map(([k, v]) => [k, room(v)])), ...(plan ? { plan: { ...plan, rooms: plan.rooms.map((r) => ({ ...r, id: room(r.name) ?? r.name })) } } : {}), ...(layout ? { layout } : {}) } };
}
/** names of rooms become Home Assistant's ids of them, once the rooms exist */
export function settle(x, areas) {
  if (Array.isArray(x)) return x.map((v) => settle(v, areas));
  if (x && typeof x === 'object') {
    if (Object.keys(x).length === 1 && '$area' in x) return areas.find((a) => same(a.name, x.$area))?.area_id ?? null;
    return Object.fromEntries(Object.entries(x).map(([k, v]) => (k === '$area' ? ['area', areas.find((a) => same(a.name, v))?.area_id ?? null] : [k, settle(v, areas)])));
  }
  return x;
}
