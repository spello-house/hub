// A scene of the app is a Home Assistant script, and nothing else: what it does, and the words it was made with, are both
// in it (variables.spello). So it finishes when the phone is closed, a voice, a button or a clock can start it, and Home
// Assistant's own backup holds it. Whoever changes it there has the last word. Pure: desk.mjs does the talking.
import { createHash } from 'node:crypto';
import { resolve } from './steps.mjs';

export const PREFIX = 'spello_';
export const scriptId = (id) => PREFIX + String(id).toLowerCase().replace(/[^a-z0-9_]/g, '_');
const ICON = { leave: 'mdi:home-export-outline', arrive: 'mdi:home-import-outline', evening: 'mdi:weather-sunset', night: 'mdi:weather-night', morning: 'mdi:weather-sunny', custom: 'mdi:creation' };
const MODES = new Set(['morning', 'day', 'evening', 'night', 'guarded', 'away']);
const TO = new Set(['on', 'off', 'open', 'closed']), PARTS = new Set(['lights', 'covers', 'climate']), ALARM = { disarm: 'alarm_disarm', arm_home: 'alarm_arm_home', arm_away: 'alarm_arm_away' };

/** What every home starts with. The steps speak of rooms, never of devices, so they fit a home nobody has seen. */
export function defaults(home) {
  const has = new Set(home.house.areas.map((a) => a.code)), lit = (a) => (a && has.has(a) ? [{ kind: 'room', room: `a${a}`, part: 'lights', to: 'on' }] : []);
  const all = (part, to) => ({ kind: 'room', room: '*', part, to }), { entry, living } = home.roles;
  return [
    { id: 'leave', name: 'יציאה מהבית', icon: 'leave', suggest: [], confirm: true, steps: [all('lights', 'off'), all('covers', 'closed'), all('climate', 'off'), { kind: 'alarm', to: 'arm_away' }] },
    { id: 'arrive', name: 'הגעתי הביתה', icon: 'arrive', suggest: ['away'], confirm: false, steps: [{ kind: 'alarm', to: 'disarm' }, ...lit(entry), ...lit(living)] },
    { id: 'evening', name: 'ערב', icon: 'evening', suggest: ['evening'], confirm: false, steps: [...lit(living), all('covers', 'closed')] },
    { id: 'night', name: 'לילה טוב', icon: 'night', suggest: ['night'], confirm: true, steps: [all('lights', 'off'), all('covers', 'closed'), { kind: 'alarm', to: 'arm_home' }] },
  ];
}

/** a scene somebody sent, or null when it is not one */
export function clean(s) {
  if (!s || typeof s !== 'object' || !/^[\w-]{1,40}$/.test(s.id ?? '') || typeof s.name !== 'string' || !s.name.trim() || !Array.isArray(s.steps) || s.steps.length > 400) return null;
  const steps = s.steps.flatMap((x) => {
    if (x?.kind === 'room' && /^(\*|a[\w-]{1,80})$/.test(x.room ?? '') && PARTS.has(x.part) && TO.has(x.to)) return [{ kind: 'room', room: x.room, part: x.part, to: x.to }];
    if (x?.kind === 'control' && /^[a-z_]+\.[a-z0-9_]+$/.test(x.entityId ?? '') && TO.has(x.to)) return [{ kind: 'control', entityId: x.entityId, to: x.to }];
    if (x?.kind === 'alarm' && ALARM[x.to]) return [{ kind: 'alarm', to: x.to }];
    if (x?.kind === 'vacuum' && ['start', 'dock'].includes(x.to)) return [{ kind: 'vacuum', to: x.to }];
    return [];
  });
  return { id: s.id, name: s.name.trim().slice(0, 60), icon: ICON[s.icon] ? s.icon : 'custom', suggest: Array.isArray(s.suggest) ? s.suggest.filter((x) => MODES.has(x)).slice(0, 8) : [], confirm: Boolean(s.confirm), steps };
}

const DEAD = ['unavailable', 'unknown'];
const usable = (st) => st && !DEAD.includes(st.state);
/** What one thing needs, by its domain: the service, whether a state still needs it (for the undo), and the same question in Home Assistant's own words. */
function ask(domain, to) {
  const open = to === 'on' || to === 'open';
  if (domain === 'cover') return open
    ? { service: 'cover.open_cover', needs: (s) => (s.attributes.current_position === undefined ? s.state !== 'open' : Number(s.attributes.current_position) < 100), where: "(state_attr(e, 'current_position') | int(0) < 100 if state_attr(e, 'current_position') is not none else not is_state(e, 'open'))" }
    : { service: 'cover.close_cover', needs: (s) => (s.attributes.current_position === undefined ? s.state !== 'closed' : Number(s.attributes.current_position) > 0), where: "(state_attr(e, 'current_position') | int(0) > 0 if state_attr(e, 'current_position') is not none else not is_state(e, 'closed'))" };
  if (domain === 'vacuum') return to === 'start'
    ? { service: 'vacuum.start', needs: (s) => s.state !== 'cleaning', where: "not is_state(e, 'cleaning')" }
    : { service: 'vacuum.return_to_base', needs: (s) => ['cleaning', 'returning', 'paused'].includes(s.state), where: "is_state(e, ['cleaning', 'returning', 'paused'])" };
  return { service: `${domain}.turn_${open ? 'on' : 'off'}`, needs: (s) => (s.state === 'off') === open, where: open ? "is_state(e, 'off')" : "not is_state(e, 'off')" };
}
/** only what is not there yet: a relay is not clicked and an air conditioner does not beep for nothing */
const those = (ids, where) => `{% set ns = namespace(l=[]) %}{% for e in ${JSON.stringify(ids)} %}{% if not is_state(e, ['unavailable', 'unknown']) and ${where} %}{% set ns.l = ns.l + [e] %}{% endif %}{% endfor %}{{ ns.l }}`;

/** the things a scene would change from how they are now */
export function changes(steps, controls, states) {
  return resolve(steps, controls).things.filter((t) => { const s = states.get(t.entityId); return usable(s) && ask(t.entityId.split('.')[0], t.to).needs(s); }).map((t) => t.entityId);
}
const wants = (e, to) => Boolean(e?.attributes?.code_format) && (to === 'disarm' || e.attributes.code_arm_required !== false);
/** what the scene does with the alarm, and whether it takes a code only a person knows */
export function alarmOf(steps, controls, panel) { const { alarm } = resolve(steps, controls); return !alarm || !panel ? null : { to: alarm, entityId: panel.entity_id, service: ALARM[alarm], code: wants(panel, alarm) }; }

export function sequence(steps, controls, panel) {
  const { things } = resolve(steps, controls), groups = new Map();
  for (const t of things) { const a = ask(t.entityId.split('.')[0], t.to), g = groups.get(a.service) ?? { ...a, ids: [] }; g.ids.push(t.entityId); groups.set(a.service, g); }
  // together, and one that does not answer does not hold back the others
  const move = [...groups.values()].map((g) => ({ action: g.service, target: { entity_id: those(g.ids, g.where) }, continue_on_error: true }));
  const alarm = alarmOf(steps, controls, panel);
  // a code is never written into Home Assistant: the hub gives it on the way (index.mjs)
  const guard = alarm && !alarm.code ? [{ action: `alarm_control_panel.${alarm.service}`, target: { entity_id: alarm.entityId } }] : [];
  const body = move.length ? [{ parallel: move }] : [];
  return alarm?.to === 'disarm' ? [...guard, ...body] : [...body, ...guard];
}
// ---------- what is ours, and what somebody changed ----------
/** the same thing, however Home Assistant's editor happened to write it down */
const plain = (x) => (Array.isArray(x) ? x.map(plain) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().filter((k) => k !== 'metadata' && !(x[k] && typeof x[k] === 'object' && !Array.isArray(x[k]) && !Object.keys(x[k]).length)).map((k) => [k, plain(x[k])])) : x);
export const seal = (x) => createHash('sha1').update(JSON.stringify(plain(x))).digest('hex').slice(0, 12);
/** until 0.3 the app wrote over whatever was there, and said so in the description */
const before3 = (body) => !body?.variables?.spello && /יידרס/.test(body?.description ?? '');
const SAYS = 'נכתב מ-Spello. אפשר לשנות גם כאן: מה שמשתנה כאן נשאר, ו-Spello לא כותבת מעליו.';

export function script(scene, controls, panel, was = null) {
  const steps = sequence(scene.steps, controls, panel), own = was?.icon && !Object.values(ICON).includes(was.icon) && scene.icon === 'custom' ? was.icon : null;
  return { alias: scene.name, icon: own ?? ICON[scene.icon] ?? ICON.custom, description: SAYS, mode: 'single', max_exceeded: 'silent', variables: { spello: { v: 1, n: scene.n ?? 0, confirm: scene.confirm, suggest: scene.suggest, steps: scene.steps, seal: seal(steps) } }, sequence: steps };
}
/** the scene a script was written from, or null when it is not one of ours. `edited`: what it does was changed in Home Assistant */
export function fromScript(key, body) {
  const d = body?.variables?.spello; if (!d || !Array.isArray(d.steps)) return null;
  const s = clean({ id: key.slice(PREFIX.length), name: String(body.alias ?? key), icon: Object.keys(ICON).find((k) => ICON[k] === body.icon) ?? 'custom', suggest: d.suggest, confirm: d.confirm, steps: d.steps });
  return s && { ...s, n: Number(d.n) || 0, edited: seal(body.sequence) !== d.seal, ...(seal(body.sequence) !== d.seal ? { bold: /alarm_disarm|lock\.(unlock|open)/.test(JSON.stringify(body.sequence)) } : {}) };
}

// ---------- a scene by the clock: an automation of Home Assistant ----------
export const AT = `${PREFIX}at_`;
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
/** when, as somebody sent it, or null when it is not a time */
export function cleanAt(at) {
  if (!at || typeof at !== 'object') return null;
  const days = DAYS.filter((d) => Array.isArray(at.days) && at.days.includes(d)); if (!days.length) return null;
  if (at.by === 'time') return /^([01]\d|2[0-3]):[0-5]\d$/.test(at.time ?? '') ? { by: 'time', time: at.time, days } : null;
  if (at.by === 'sunset' || at.by === 'sunrise') { const shift = Math.round(Number(at.shift ?? 0)); return Math.abs(shift) <= 120 ? { by: at.by, shift, days } : null; }
  return null;
}
const hm = (m) => `${m < 0 ? '-' : ''}${String(Math.floor(Math.abs(m) / 60)).padStart(2, '0')}:${String(Math.abs(m) % 60).padStart(2, '0')}:00`;
const does = (b) => [b.triggers, b.conditions, b.actions];
export function clock(scene, at, entity) {
  const body = { triggers: [at.by === 'time' ? { trigger: 'time', at: `${at.time}:00` } : { trigger: 'sun', event: at.by, offset: hm(at.shift) }], conditions: at.days.length === 7 ? [] : [{ condition: 'time', weekday: at.days }], actions: [{ action: 'script.turn_on', target: { entity_id: entity } }] };
  return { alias: `Spello · ${scene.name}, לפי שעה`, description: SAYS, mode: 'single', variables: { spello: { v: 1, at, seal: seal(does(body)) } }, ...body };
}
export const fromClock = (body) => { const d = body?.variables?.spello, at = cleanAt(d?.at); return d ? { ...(at ?? { by: 'time', time: '00:00', days: [] }), edited: !at || seal(does(body)) !== d.seal } : null; };
/** an automation nobody but the app has touched: only such a one is written again */
export const ours = (body) => before3(body) || (Boolean(body?.variables?.spello) && seal(does(body)) === body.variables.spello.seal);
/** what the clock may start: not a scene that turns the alarm off */
export const clockSafe = (scene) => voiceSafe(scene);

/** what a voice may start: anything but a scene that turns the alarm off */
export const voiceSafe = (scene) => (scene.edited ? !scene.bold : !scene.steps.some((s) => s.kind === 'alarm' && s.to === 'disarm'));
/** the words for them: "הפעל את לילה טוב", and a name of two words or more by itself */
export function sentences(scenes) {
  const plain = (n) => n.replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim(), list = scenes.map((s) => ({ s, name: plain(s.name) })).filter((x) => x.name);
  const body = {
    triggers: list.map(({ s, name }) => ({ trigger: 'conversation', id: scriptId(s.id), command: [`(הפעל|הפעילי|תפעיל|תפעילי|להפעיל|הרץ|תריץ) [את] [הסצנה|סצנת] ${name}`, ...(name.includes(' ') ? [name] : [])] })), conditions: [],
    actions: [{ action: 'script.turn_on', target: { entity_id: 'script.{{ trigger.id }}' } }, { set_conversation_response: 'בסדר' }],
  };
  return { alias: 'Spello · סצנות בקול', description: SAYS, mode: 'parallel', variables: { spello: { v: 1, seal: seal(does(body)) } }, ...body };
}
/** how things were, in the words of scene.apply */
export const before = (ids, states) => Object.fromEntries(ids.map((id) => { const { friendly_name, icon, entity_picture, ...a } = states.get(id).attributes ?? {}; return [id, { state: states.get(id).state, ...a }]; }));
