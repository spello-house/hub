// A scene of the app, written as a Home Assistant script. The house runs it, so it finishes when the phone is closed, and
// a voice, a button on the wall or a clock can start it like any other script. Pure: index.mjs does the talking.
import { resolve } from './steps.mjs';

export const PREFIX = 'spello_';
export const scriptId = (id) => PREFIX + String(id).toLowerCase().replace(/[^a-z0-9_]/g, '_');
const ICON = { leave: 'mdi:home-export-outline', arrive: 'mdi:home-import-outline', evening: 'mdi:weather-sunset', night: 'mdi:weather-night', morning: 'mdi:weather-sunny', custom: 'mdi:creation' };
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
    if (x?.kind === 'room' && typeof x.room === 'string' && PARTS.has(x.part) && TO.has(x.to)) return [{ kind: 'room', room: x.room, part: x.part, to: x.to }];
    if (x?.kind === 'control' && /^[a-z_]+\.[a-z0-9_]+$/.test(x.entityId ?? '') && TO.has(x.to)) return [{ kind: 'control', entityId: x.entityId, to: x.to }];
    if (x?.kind === 'alarm' && ALARM[x.to]) return [{ kind: 'alarm', to: x.to }];
    if (x?.kind === 'vacuum' && ['start', 'dock'].includes(x.to)) return [{ kind: 'vacuum', to: x.to }];
    return [];
  });
  return { id: s.id, name: s.name.trim().slice(0, 60), icon: ICON[s.icon] ? s.icon : 'custom', suggest: Array.isArray(s.suggest) ? s.suggest.filter((x) => typeof x === 'string').slice(0, 8) : [], confirm: Boolean(s.confirm), steps };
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
export const script = (scene, controls, panel) => ({ alias: scene.name, icon: ICON[scene.icon] ?? ICON.custom, description: 'סצנה של Spello. עורכים אותה באפליקציה; שינוי שנעשה כאן יידרס.', mode: 'single', max_exceeded: 'silent', sequence: sequence(scene.steps, controls, panel) });
/** what a voice may start: anything but a scene that turns the alarm off */
export const voiceSafe = (scene) => !scene.steps.some((s) => s.kind === 'alarm' && s.to === 'disarm');
/** the words for them: "הפעל את לילה טוב", and a name of two words or more by itself */
export function sentences(scenes) {
  const plain = (n) => n.replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim(), list = scenes.map((s) => ({ s, name: plain(s.name) })).filter((x) => x.name);
  return {
    alias: 'Spello · סצנות בקול', description: 'המילים שמפעילות את הסצנות של Spello. נכתב מהאפליקציה; שינוי שנעשה כאן יידרס.', mode: 'parallel',
    triggers: list.map(({ s, name }) => ({ trigger: 'conversation', id: scriptId(s.id), command: [`(הפעל|הפעילי|תפעיל|תפעילי|להפעיל|הרץ|תריץ) [את] [הסצנה|סצנת] ${name}`, ...(name.includes(' ') ? [name] : [])] })), conditions: [],
    actions: [{ action: 'script.turn_on', target: { entity_id: 'script.{{ trigger.id }}' } }, { set_conversation_response: 'בסדר' }],
  };
}
/** how things were, in the words of scene.apply */
export const before = (ids, states) => Object.fromEntries(ids.map((id) => { const { friendly_name, icon, entity_picture, ...a } = states.get(id).attributes ?? {}; return [id, { state: states.get(id).state, ...a }]; }));
