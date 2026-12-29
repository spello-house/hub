// The model of a home, drawn from its rooms. Whoever sets a home up measures rectangles; the walls, the doors, the windows,
// the furniture and where the lamps hang are worked out here. A plan written by hand in home.json wins. Pure.
//   layout: { rooms: [{ area, at: [x, y, w, h], floor?, open?, things?, out?, windows? }], doors?: [[area, area|null]] }   (metres)
const FURNISH = [
  [/סלון|living|משפחה/i, 'wood', ['rug', 'sofa', 'table', 'plant']], [/מטבח|kitchen/i, 'tile', ['kitchen', 'fridge', 'island']], [/אוכל|dining/i, 'wood', ['dining']],
  [/הורים|שינה|master|bed|suite|אורחים|guest/i, 'wood', ['bed']], [/ילד|נוער|תינוק|kid|child|nursery/i, 'wood', ['kidsbed', 'shelf']], [/עבודה|משרד|office|study/i, 'wood', ['desk', 'shelf']],
  [/אמבט|מקלחת|רחצה|bath/i, 'tile', ['bath']], [/כביסה|שירות|laundry|utility/i, 'tile', ['washer']], [/כניסה|מבואה|מסדרון|entr|hall/i, 'tile', ['console']],
  [/גינה|חצר|garden|yard/i, 'grass', ['tree', 'tree', 'lounger']], [/מרפסת|דק|balcony|terrace|deck|patio/i, 'deck', ['lounger', 'plant']],
];
const kindOf = (name) => FURNISH.find(([re]) => re.test(name)) ?? [null, 'wood', []];
const r2 = (n) => Math.round(n * 100) / 100, near = (a, b) => Math.abs(a - b) < 0.02;

/** each side of a room, as [axis 'x'|'y' it runs along, the fixed coordinate, from, to, which way is into the room] */
const sides = ([x, y, w, h]) => [['x', y, x, x + w, 1], ['x', y + h, x, x + w, -1], ['y', x, y, y + h, 1], ['y', x + w, y, y + h, -1]];

export function drawPlan(layout, home) {
  const nameOf = new Map(home.house.areas.map((a) => [a.code, a])), rooms = (layout?.rooms ?? []).filter((r) => nameOf.has(r.area) && Array.isArray(r.at) && r.at.length === 4 && r.at.every((n) => Number.isFinite(n)) && r.at[2] > 0.3 && r.at[3] > 0.3);
  if (!rooms.length) return null;
  const x0 = Math.min(...rooms.map((r) => r.at[0])), y0 = Math.min(...rooms.map((r) => r.at[1]));
  const R = rooms.map((r) => { const a = nameOf.get(r.area), k = kindOf(a.name); return { ...r, name: a.name, at: [r2(r.at[0] - x0), r2(r.at[1] - y0), r2(r.at[2]), r2(r.at[3])], out: r.out ?? a.kind === 'out', floor: r.floor ?? k[1], stuff: r.things ?? k[2] }; });
  const plan = { w: r2(Math.max(...R.map((r) => r.at[0] + r.at[2]))), h: r2(Math.max(...R.map((r) => r.at[1] + r.at[3]))), rooms: R.map((r) => ({ id: r.area, name: r.name, at: r.at, floor: r.floor, ...(r.open ? { open: r.open } : {}) })), walls: [], things: [], lamps: [], airs: [], shades: [] };

  // walls: every side of an indoor room, cut where neighbours begin and end, so a wall between two rooms is there once
  const inside = R.filter((r) => !r.out), segs = new Map(), windows = new Map();
  for (const r of inside) for (const [ax, at, from, to] of sides(r.at)) {
    const cuts = new Set([from, to]);
    for (const o of R) if (o !== r) for (const [ax2, at2, f2, t2] of sides(o.at)) if (ax2 === ax && near(at, at2)) for (const c of [f2, t2]) if (c > from + 0.02 && c < to - 0.02) cuts.add(r2(c));
    const p = [...cuts].sort((a, b) => a - b);
    for (let i = 0; i + 1 < p.length; i++) { const key = `${ax}:${r2(at)}:${r2(p[i])}:${r2(p[i + 1])}`, s = segs.get(key) ?? { ax, at: r2(at), from: r2(p[i]), to: r2(p[i + 1]), by: [] }; s.by.push(r); segs.set(key, s); }
  }
  const beyond = (s, r) => R.find((o) => o !== r && o.out && sides(o.at).some(([ax, at, f, t]) => ax === s.ax && near(at, s.at) && f < s.to - 0.1 && t > s.from + 0.1));
  const wanted = (layout.doors ?? []).map(([a, b]) => [a, b ?? null, false]);
  const open = (a, b) => { const d = wanted.find((x) => !x[2] && ((x[0] === a && x[1] === b) || (x[1] === a && x[0] === b))); if (d) d[2] = true; return Boolean(d); };
  // no doors were given: every room gets one, to the neighbour it shares the longest wall with
  if (!layout.doors) { const linked = new Set(); for (const s of [...segs.values()].filter((s) => s.by.length === 2 && s.to - s.from >= 0.9).sort((a, b) => (b.to - b.from) - (a.to - a.from))) { const [a, b] = s.by.map((r) => r.area); if (linked.has(a) && linked.has(b)) continue; linked.add(a); linked.add(b); wanted.push([a, b, false]); } }
  for (const s of [...segs.values()].sort((a, b) => (b.to - b.from) - (a.to - a.from))) {
    const [a, b] = s.by, len = s.to - s.from, mid = (s.from + s.to) / 2, gaps = [];
    if (a && b) { if (a.open && a.open === b.open) continue; if (len >= 0.9 && open(a.area, b.area)) gaps.push([mid - 0.45, mid + 0.45, 0]); }
    else {
      const yard = beyond(s, a);
      if (len >= 1.1 && (open(a.area, yard?.area ?? null) || (yard && open(a.area, null)))) gaps.push([mid - (yard ? 0.9 : 0.5), mid + (yard ? 0.9 : 0.5), 0].map((n, i) => (i < 2 ? Math.min(s.to - 0.1, Math.max(s.from + 0.1, n)) : n)));
      else if (len >= 1.6 && a.windows !== 0 && (windows.get(a.area)?.length ?? 0) < (a.windows ?? 2)) { const w = Math.min(2.2, len * 0.5); gaps.push([mid - w / 2, mid + w / 2, 0.38]); windows.set(a.area, [...(windows.get(a.area) ?? []), { ax: s.ax, at: s.at, mid, w }]); }
    }
    const P = (n) => (s.ax === 'x' ? [n, s.at] : [s.at, n]);
    plan.walls.push({ a: P(s.from), b: P(s.to), ...(gaps.length ? { gaps: gaps.map((g) => g.map(r2)) } : {}) });
  }

  // furniture along the walls, the rest in the middle
  for (const r of R) {
    const [x, y, w, h] = r.at, cx = x + w / 2, cy = y + h / 2; let k = 0;
    const slots = [[x + 0.7, y + 0.6], [x + w - 0.7, y + 0.6], [x + 0.7, y + h - 0.6], [x + w - 0.7, y + h - 0.6]];
    for (const t of r.stuff) {
      if (Array.isArray(t)) { plan.things.push([t[0], r2(x + t[1]), r2(y + t[2]), ...(t[3] !== undefined ? [t[3]] : [])]); continue; }
      const big = { sofa: 2.4, bed: 2, dining: 2.2, island: 2.6, kitchen: 2.4 }[t] ?? 0; if (Math.min(w, h) < big) continue;
      const at = ['rug', 'table', 'dining', 'island'].includes(t) ? [cx, cy] : t === 'sofa' ? [cx, y + h - 0.65] : t === 'bed' ? [cx, y + 1.1] : t === 'kitchen' ? [cx, y + 0.4] : t === 'desk' ? [cx, y + 0.5] : slots[(k += 1) % 4];
      plan.things.push([t, r2(at[0]), r2(at[1])]);
    }
  }

  // devices, where their room is: the first light hangs in the middle, the others stand around it
  const codeOf = new Map(home.house.areas.map((a) => [a.name, a.code])), here = (r) => home.house.items.filter((i) => codeOf.get(i.area) === r.area), spot = layout.at ?? {};
  for (const r of R) {
    const [x, y, w, h] = r.at, cx = x + w / 2, cy = y + h / 2, mine = here(r), lights = mine.filter((i) => i.id.startsWith('light.')).sort((a, b) => (b.name.includes('תקרה') ? 1 : 0) - (a.name.includes('תקרה') ? 1 : 0));
    lights.forEach((l, i) => {
      const n = l.name, kind = r.out ? 'string' : /פס|לד|led|strip/i.test(n) ? 'strip' : /שולחן|desk/i.test(n) ? 'desk' : /עומד|קריאה|floor|reading/i.test(n) ? 'floor' : /ספוט|שקוע|spot/i.test(n) ? 'spots' : /קיר|wall/i.test(n) ? 'wall' : i === 0 ? 'pendant' : 'floor';
      const a = (i - 1) / Math.max(1, lights.length - 1) * Math.PI * 2 + 0.6, z = { pendant: 1.5, spots: 1.6, strip: 0.8, desk: 0.95, floor: 0.95, wall: 1.1, string: 1.1 }[kind];
      const at = spot[l.id] ?? (i === 0 ? [cx, cy] : [cx + Math.cos(a) * w * 0.34, cy + Math.sin(a) * h * 0.34]);
      plan.lamps.push({ id: l.id, at: [r2(at[0]), r2(at[1]), z], kind, power: i === 0 ? 1.2 : 0.75 });
    });
    const wins = windows.get(r.area) ?? [];
    mine.filter((i) => i.id.startsWith('climate.')).forEach((c, i) => { const s = spot[c.id]; plan.airs.push({ id: c.id, at: s ? [r2(s[0]), r2(s[1])] : [r2(cx + i * 0.9), r2(y + 0.1)], dir: [0, 1] }); });
    mine.filter((i) => i.id.startsWith('cover.')).forEach((c, i) => { const v = wins[i % (wins.length || 1)]; if (v) plan.shades.push({ id: c.id, at: v.ax === 'x' ? [r2(v.mid), v.at] : [v.at, r2(v.mid)], w: r2(v.w), along: v.ax, sill: 0.38 }); });
    if (!plan.robot) { const v = mine.find((i) => i.id.startsWith('vacuum.')); if (v) plan.robot = { id: v.id, dock: [r2(x + w - 0.4), r2(y + h - 0.4)] }; }
    if (!plan.screen) { const t = mine.find((i) => i.id.startsWith('media_player.') && /tv|טלוויז|מסך|screen/i.test(`${i.id} ${i.name}`)); if (t) plan.screen = { id: t.id, at: [r2(cx), r2(y + 0.12)], dir: [0, 1] }; }
  }
  // the model lights sixteen lamps at most: the main one of every room comes before the second of any
  plan.lamps.sort((a, b) => b.power - a.power);
  const alarm = home.house.items.find((i) => i.id.startsWith('alarm_control_panel.')); if (alarm) plan.alarm = alarm.id;
  return plan;
}
