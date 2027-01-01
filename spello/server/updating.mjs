// Keeping Home Assistant up to date by itself: at night, after a backup, and only as far as this version of Spello was
// tested with. Off until the owner turns it on. Pure: desk.mjs does the talking.
const nums = (v) => String(v ?? '').split('.').map((x) => parseInt(x, 10) || 0);
export const newer = (a, b) => { const x = nums(a), y = nums(b); for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0); return false; };
/** the version to go to, or null. Anything that looks wrong is a reason to wait for the next night */
export function nextCore({ states = [], entities = [], tested, hour, busy = false }) {
  const e = entities.find((x) => x.platform === 'hassio' && /home_assistant_core.*version_latest/.test(x.unique_id ?? '')), s = e && states.find((x) => x.entity_id === e.entity_id); if (!s || s.state !== 'on' || s.attributes.in_progress || busy || hour !== 3) return null;
  const { installed_version: at, latest_version: last, supported_features: f = 0 } = s.attributes; if (!at || !last || !tested?.to || /b|dev/.test(at) || !(f & 8)) return null;
  const to = newer(last, tested.to) ? tested.to : last; if (!newer(to, at)) return null;
  return to !== last && !(f & 2) ? null : { entity: s.entity_id, to, from: at, exact: to !== last };
}
