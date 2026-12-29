// What the app may ask of Home Assistant. The hub speaks to Home Assistant with the app's own token, which can do
// everything; a person at the panel can run the home, and nothing here can change how Home Assistant itself is set up. Pure.
const READ = new Set(['ping', 'supported_features', 'get_config', 'get_states', 'subscribe_entities', 'unsubscribe_events', 'logbook/get_events', 'history/history_during_period', 'recorder/statistics_during_period', 'camera/capabilities', 'camera/stream', 'camera/webrtc/get_client_config', 'camera/webrtc/offer', 'camera/webrtc/candidate']);
const EVENTS = new Set(['area_registry_updated', 'floor_registry_updated', 'device_registry_updated', 'entity_registry_updated']);
const DOMAINS = new Set(['light', 'switch', 'climate', 'cover', 'fan', 'humidifier', 'water_heater', 'lock', 'alarm_control_panel', 'media_player', 'vacuum', 'lawn_mower', 'valve', 'siren', 'scene', 'script', 'button', 'input_button', 'input_boolean', 'input_number', 'input_select', 'input_text', 'input_datetime', 'number', 'select', 'text', 'time', 'date', 'datetime', 'timer', 'todo', 'remote', 'counter']);
const SERVICES = new Set(['homeassistant.turn_on', 'homeassistant.turn_off', 'homeassistant.toggle']);
// services of those domains that build rather than use
const BUILD = new Set(['reload', 'create', 'apply', 'delete']);
/** a guest: the same words, about their own things only, named one by one */
const GUEST_READ = new Set(['ping', 'supported_features', 'get_config', 'unsubscribe_events']);
// switch: a relay the home calls a lamp; `only` lets through the ones that are, by name
const GUEST_DOMAINS = new Set(['light', 'switch', 'climate', 'cover', 'fan', 'humidifier', 'media_player', 'vacuum']);

const list = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const only = (m, ids) => {
  const t = m.target ?? {}, d = m.service_data ?? {}, named = [...list(t.entity_id), ...list(d.entity_id)];
  const wide = [t, d].some((x) => ['area_id', 'device_id', 'floor_id', 'label_id'].some((k) => list(x[k]).length));
  return !wide && named.length > 0 && named.every((id) => ids.has(id));
};
/** @param who {{access: 'owner'|'member'|'guest', ids?: Set<string>}} */
export function allowed(m, who = { access: 'member' }) {
  if (!m || typeof m !== 'object' || typeof m.type !== 'string') return false;
  if (m.type === 'subscribe_events') return EVENTS.has(m.event_type);
  if (who.access === 'guest') {
    const ids = who.ids ?? new Set();
    if (GUEST_READ.has(m.type)) return true;
    if (m.type === 'subscribe_entities') return list(m.entity_ids).length > 0 && m.entity_ids.every((id) => ids.has(id));
    if (m.type === 'call_service') return GUEST_DOMAINS.has(m.domain) && !BUILD.has(m.service) && only(m, ids);
    return false;
  }
  if (READ.has(m.type)) return true;
  if (m.type === 'conversation/process') return typeof m.agent_id === 'string' && Boolean(who.agents?.has(m.agent_id));
  if (m.type === 'call_service') return !BUILD.has(m.service) && (DOMAINS.has(m.domain) || SERVICES.has(`${m.domain}.${m.service}`) || Boolean(who.services?.has(`${m.domain}.${m.service}`)));
  return false;
}
/** the app asks to watch everything; a guest is given their own */
export const narrow = (m, who) => (m?.type === 'subscribe_entities' && who.access === 'guest' ? { ...m, entity_ids: [...(who.ids ?? [])] } : m);
export const refusal = (m, message = 'Spello does not pass this on to Home Assistant', code = 'not_allowed') => ({ id: m?.id ?? 0, type: 'result', success: false, error: { code, message } });
