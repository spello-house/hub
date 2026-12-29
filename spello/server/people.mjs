// Who is asking. Home Assistant signs people in and tells the hub who it is; what each may do in the app is here.
//   owner   runs the home and decides about the others: Home Assistant's own administrators
//   member  lives in the home: everything but the decisions
//   guest   a child, a guest: light, air, blinds, screens and the robot. No locks, no alarm, no cameras, no relays.
// Somebody Home Assistant let in and nobody has spoken for yet is a guest. Pure.
import { DOORS } from './home.mjs';
export const isAdmin = (u) => Boolean(u?.is_owner || u?.group_ids?.includes('system-admin'));
export const accessOf = (user, people = {}) => (!user || user.is_active === false ? 'guest' : isAdmin(user) ? 'owner' : people[user.id] === 'member' ? 'member' : 'guest');
/** the group in Home Assistant that goes with it: a guest there may look and not touch, so its own pages are no way around */
export const GROUP = { member: 'system-users', guest: 'system-read-only' };

const EASY = new Set(['light', 'climate', 'cover', 'fan', 'humidifier', 'media_player', 'vacuum']);
const SEEN = new Set(['temperature', 'humidity', 'illuminance', 'carbon_dioxide', 'pm25']);
export const forGuest = (state) => { const d = state.entity_id.split('.')[0], c = state.attributes?.device_class; return EASY.has(d) ? !(d === 'cover' && DOORS.has(c)) : d === 'sensor' && SEEN.has(c); };

/** the home as a guest sees it: what is not theirs is not there, rather than there and refused */
export function guestHome(home, states) {
  const by = new Map(states.map((s) => [s.entity_id, s])), ok = (id) => by.has(id) && forGuest(by.get(id));
  const items = home.house.items.filter((i) => ok(i.id) || (i.cat === 'light' && by.has(i.id))).map((i) => ({ ...i, battery: null })), keep = new Set(items.map((i) => i.id)), plan = home.plan && { ...home.plan };
  if (plan) { delete plan.alarm; for (const k of ['lamps', 'airs', 'shades']) plan[k] = (plan[k] ?? []).filter((x) => keep.has(x.id)); for (const k of ['screen', 'robot']) if (plan[k] && !keep.has(plan[k].id)) delete plan[k]; }
  return { ...home, plan, routines: [], energy: null, vacuum: null, agent: null, shabbat: null, devices: { models: {} }, house: { ...home.house, items }, mapping: { items: Object.fromEntries(Object.entries(home.mapping.items).filter(([id]) => keep.has(id))) } };
}
/** a scene a guest may run: no alarm, and nothing in it that is not theirs */
export const sceneForGuest = (scene, ids, resolved) => !scene.steps.some((s) => s.kind === 'alarm') && resolved.things.every((t) => ids.has(t.entityId));
