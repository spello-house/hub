// What a scene's steps come to, in this home, now. One answer for the hub (which writes the scene into Home Assistant)
// and for the app (which says what is about to happen): both import this file. Pure.
export const PART = { lights: 'light', covers: 'cover', climate: 'climate' };

/** what a control is to a scene, from the item the hub made of it */
export function kindOf(item) {
  const d = item.id.split('.')[0];
  if (d === 'media_player') return 'media';
  if (d === 'vacuum') return 'vacuum';
  return ['light', 'switch', 'climate', 'cover', 'more'].includes(item.cat) ? item.cat : null;
}
/** the controls of a home, each with its room ("a" + the area's id) */
export function controlsOf(home) {
  const code = new Map(home.house.areas.map((a) => [a.name, `a${a.code}`]));
  return home.house.items.flatMap((i) => { const kind = kindOf(i); return kind ? [{ entityId: i.id, kind, room: code.get(i.area) ?? null }] : []; });
}
/** The first step that names a thing decides it: "the living room on, all the rest off". */
export function resolve(steps, controls) {
  const seen = new Set(), things = []; let alarm = null;
  const add = (c, to) => { if (!seen.has(c.entityId)) { seen.add(c.entityId); things.push({ entityId: c.entityId, to }); } };
  for (const s of steps) {
    if (s.kind === 'room') { for (const c of controls) if (c.kind === PART[s.part] && (s.room === '*' || c.room === s.room)) add(c, s.to); }
    else if (s.kind === 'control') { const c = controls.find((x) => x.entityId === s.entityId); if (c) add(c, s.to); }
    else if (s.kind === 'vacuum') { const c = controls.find((x) => x.kind === 'vacuum'); if (c) add(c, s.to); }
    else if (s.kind === 'alarm') alarm = s.to;
  }
  return { things, alarm };
}
