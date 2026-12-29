// The state of the home, as somebody who looks after it would ask: what stopped answering, is there a backup, what waits
// for an update, what needs the internet. Read from Home Assistant, on the box, and shown to the owner. Pure.
const HOUR = 3600e3, DAY = 24 * HOUR;
const ms = (v) => { const t = Date.parse(v ?? ''); return Number.isNaN(t) ? null : t; };
export const ago = (t, now) => { const d = now - t; return d < HOUR ? 'פחות משעה' : d < DAY ? (Math.round(d / HOUR) === 1 ? 'שעה' : Math.round(d / HOUR) === 2 ? 'שעתיים' : `${Math.round(d / HOUR)} שעות`) : Math.round(d / DAY) === 1 ? 'יום' : Math.round(d / DAY) === 2 ? 'יומיים' : `${Math.round(d / DAY)} ימים`; };
const count = (n, one, many) => (n === 1 ? one : `${n} ${many}`);
/** how a device talks to Home Assistant, by its integration (iot_class in the integration's own manifest) */
const NET = { cloud_polling: 'cloud', cloud_push: 'cloud', local_polling: 'local', local_push: 'local', calculated: 'local', assumed_state: 'local' };

/** the devices of the home that stop without the internet, and those that do not */
export function reach({ entities = [], devices = [], manifests = [] }, ids) {
  const cls = new Map(manifests.map((m) => [m.domain, NET[m.iot_class] ?? null])), reg = new Map(entities.map((e) => [e.entity_id, e])), dev = new Map(devices.map((d) => [d.id, d]));
  const by = new Map();
  for (const id of ids) {
    const e = reg.get(id); if (!e?.platform) continue;
    const net = cls.get(e.platform) ?? 'unknown', d = dev.get(e.device_id), key = e.device_id ?? id, was = by.get(key);
    if (!was) by.set(key, { net, name: d?.name_by_user ?? d?.name ?? e.name ?? e.original_name ?? id, from: manifests.find((m) => m.domain === e.platform)?.name ?? e.platform });
  }
  const list = [...by.values()];
  return { cloud: list.filter((x) => x.net === 'cloud'), local: list.filter((x) => x.net === 'local').length, unknown: list.filter((x) => x.net === 'unknown') };
}

export function health({ home, states = [], entities = [], devices = [], manifests = [], backup = null, issues = [], entries = [], disk = null, version = null, tested = null, scenes = null }, now = Date.now()) {
  const checks = [], add = (key, tone, title, sub, items = [], path = null) => checks.push({ key, tone, title, sub, items, path });
  const by = new Map(states.map((s) => [s.entity_id, s])), reg = new Map(entities.map((e) => [e.entity_id, e]));

  // what stopped answering: a device all of whose things in the app are silent, for an hour or more
  const group = new Map();
  for (const i of home.house.items) { const k = reg.get(i.id)?.device_id ?? i.id, g = group.get(k) ?? []; g.push(i); group.set(k, g); }
  const dead = [];
  for (const g of group.values()) {
    const st = g.map((i) => by.get(i.id));
    if (!st.every((s) => s?.state === 'unavailable')) continue;
    const since = Math.max(...st.map((s) => ms(s.last_changed) ?? now));
    if (now - since >= HOUR) dead.push({ name: `${g[0].area} · ${g[0].name}`, note: `כבר ${ago(since, now)}` });
  }
  if (dead.length) add('dead', dead.length > 4 ? 'bad' : 'warn', count(dead.length, 'מכשיר אחד לא מגיב', 'מכשירים לא מגיבים'), 'לבדוק חשמל, סוללה או Wi-Fi', dead);
  else add('dead', 'ok', 'כל המכשירים מגיבים', `${group.size} מכשירים`);

  const low = states.filter((s) => s.attributes?.device_class === 'battery' && (s.entity_id.startsWith('sensor.') ? s.state !== '' && Number(s.state) <= 15 : s.entity_id.startsWith('binary_sensor.') && s.state === 'on') && !reg.get(s.entity_id)?.hidden_by);
  if (low.length) add('battery', 'warn', count(low.length, 'סוללה אחת חלשה', 'סוללות חלשות'), 'כדאי להחליף בימים הקרובים', low.map((s) => ({ name: s.attributes.friendly_name ?? s.entity_id, note: s.entity_id.startsWith('sensor.') ? `${Math.round(Number(s.state))}%` : 'חלשה' })));

  if (backup) {
    const last = ms(backup.last_completed_automatic_backup), tried = ms(backup.last_attempted_automatic_backup), path = '/config/backup', newest = Math.max(0, ...(backup.backups ?? []).map((b) => ms(b.date) ?? 0));
    if (tried && (!last || tried > last + HOUR)) add('backup', 'bad', 'הגיבוי האחרון לא הצליח', last ? `האחרון שהצליח: לפני ${ago(last, now)}` : 'עוד לא היה גיבוי אוטומטי שהצליח', [], path);
    else if (last && now - last > 9 * DAY) add('backup', 'warn', 'הגיבוי ישן', `לפני ${ago(last, now)}`, [], path);
    else if (last) add('backup', 'ok', 'הבית מגובה', `לפני ${ago(last, now)}`, [], path);
    else add('backup', 'warn', 'אין גיבוי אוטומטי', newest ? `יש גיבוי ידני, לפני ${ago(newest, now)}` : 'אם הקופסה תתקלקל, הבית יוקם מההתחלה', [], path);
  }

  const up = states.filter((s) => s.entity_id.startsWith('update.') && s.state === 'on');
  if (up.length) add('updates', 'info', count(up.length, 'עדכון אחד מחכה', 'עדכונים מחכים'), 'לפני כל עדכון נעשה גיבוי', up.map((s) => ({ name: String(s.attributes.title ?? s.attributes.friendly_name ?? s.entity_id).replace(/ update$/i, ''), note: `${s.attributes.installed_version ?? ''} ← ${s.attributes.latest_version ?? ''}` })), '/config/updates');
  if (version && tested?.to && after(version, tested.to)) add('version', 'info', 'Home Assistant חדש מהגרסה ש-Spello נבדק עליה', `${version}, נבדק עד ${tested.to}`);

  const broken = entries.filter((e) => ['setup_error', 'setup_retry', 'migration_error', 'failed_unload'].includes(e.state));
  if (broken.length) add('entries', 'warn', count(broken.length, 'חיבור אחד לא עולה', 'חיבורים לא עולים'), 'Home Assistant ממשיך לנסות', broken.map((e) => ({ name: e.title || e.domain, note: e.reason ? String(e.reason).slice(0, 90) : e.domain })), '/config/integrations/dashboard');
  const open = issues.filter((i) => !i.ignored);
  if (open.length) add('issues', open.some((i) => i.severity === 'critical') ? 'bad' : 'info', count(open.length, 'הודעה אחת של Home Assistant', 'הודעות של Home Assistant'), 'נפתחות במסך התיקונים שלו', [], '/config/repairs');
  if (disk && disk.free < 2e9) add('disk', disk.free < 5e8 ? 'bad' : 'warn', 'המקום בקופסה נגמר', `נשארו ${(disk.free / 1e9).toFixed(1)} ג׳יגה`, [], '/config/storage');
  if (scenes?.failed?.length) add('scenes', 'warn', 'יש סצנות שלא נשמרו ב-Home Assistant', 'הן עובדות מהאפליקציה, אבל לא בקול או בכפתור', scenes.failed.map((n) => ({ name: n })));

  const tones = checks.map((c) => c.tone), tone = tones.includes('bad') ? 'bad' : tones.includes('warn') ? 'warn' : 'ok';
  return { at: now, tone, checks, reach: reach({ entities, devices, manifests }, home.house.items.map((i) => i.id)) };
}
/** "2026.12.4" after "2026.12.2" */
export const after = (a, b) => { const p = (v) => String(v).split(/[.b-]/).map(Number), x = p(a), y = p(b); for (let i = 0; i < 2; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0); return false; };

/** the same, in words to send to whoever helps: names of devices, no addresses, no codes, nothing about who is home */
export function report(h, home, versions) {
  const mark = { ok: '✓', info: '·', warn: '!', bad: '!!' };
  return [`Spello · ${home.name || 'הבית'} · ${new Date(h.at).toISOString().slice(0, 16).replace('T', ' ')} UTC`, `Spello ${versions.spello} · Home Assistant ${versions.ha}`, '', ...h.checks.flatMap((c) => [`${mark[c.tone]} ${c.title}${c.sub ? ` (${c.sub})` : ''}`, ...c.items.slice(0, 20).map((i) => `   ${i.name}${i.note ? `: ${i.note}` : ''}`)]), '', `תלויים באינטרנט: ${h.reach.cloud.length}. עובדים בלעדיו: ${h.reach.local}.`].join('\n');
}
/** what is worth telling the owner without being asked, by a stable key, so the same trouble is said once */
export const alerts = (h) => h.checks.filter((c) => c.tone === 'bad' || (c.tone === 'warn' && ['backup', 'battery', 'disk'].includes(c.key)));
