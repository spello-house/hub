// What the hub itself answers: the home, its scenes, who may do what, how the house is doing, letting help in, and setting
// a home up. Everything is kept in the app's own folder on the box, which Home Assistant's backup takes with it.
import { randomBytes, randomInt } from 'node:crypto';
import { mkdir, readFile, rename, statfs, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { buildHome } from './home.mjs';
import { shabbatIds } from './features.mjs';
import { alerts, health, report } from './health.mjs';
import { GROUP, accessOf, guestHome, isAdmin, sceneForGuest } from './people.mjs';
import { AT, PREFIX, alarmOf, before, changes, clean, cleanAt, clock, clockSafe, defaults, fromClock, fromScript, ours, script, scriptId, sentences, sequence, voiceSafe } from './scenes.mjs';
import { planSetup, settle } from './setup.mjs';
import { controlsOf, resolve } from './steps.mjs';
import { joining } from './joining.mjs';
import { keeper, proper } from './code.mjs';
import { nextCore } from './updating.mjs';

const HELPER = 'Spello · תמיכה';
/** words that only look: a screen left open on one of them does not keep the code open */
const LOOKS = new Set(['spello/add', 'spello/add/open', 'spello/health', 'spello/support', 'spello/updates', 'spello/people']);
export class No extends Error { constructor(code, message) { super(message ?? code); this.code = code; } }

export function desk({ ha, homeFile, versions, tested, log, tell }) {
  const dir = dirname(homeFile), at = (name) => (name === 'home' ? homeFile : join(dir, `${name}.json`));
  const read = async (name, or) => { try { return JSON.parse(await readFile(at(name), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') log(`${name}.json is not readable, going on without it:`, e.message); return or; } };
  const write = async (name, v) => { await mkdir(dir, { recursive: true }); const t = `${at(name)}.new`; await writeFile(t, JSON.stringify(v, null, 1)); await rename(t, at(name)); };
  // one change at a time: two phones that save together do not write over each other
  const queue = () => { let line = Promise.resolve(); return (f) => { const r = line.then(f); line = r.catch(() => {}); return r; }; };
  const turn = queue(), writing = queue(); // writing the scenes into Home Assistant takes its time, and holds up nobody else

  // who runs the home: with a code, anybody who lives here and knows it; without one, whoever runs Home Assistant
  const code = keeper(read, write);
  const owner = (me) => { if (me.access === 'guest' || (!me.coded && me.access !== 'owner')) throw new No('not_allowed'); if (me.coded && !me.open) throw new No('locked'); };
  // what a device is called and where it is: whoever lives here, and behind the code when there is one
  const hands = (me) => { lives(me); if (me.coded && !me.open) throw new No('locked'); };
  const lives = (me) => { if (me.access === 'guest') throw new No('not_allowed'); };

  // ---------- the home ----------
  let kept = null, upSince = Date.now();
  async function gather() {
    const lists = ['config/floor_registry/list', 'config/area_registry/list', 'config/device_registry/list', 'config/entity_registry/list', 'get_states', 'get_config'];
    const [[floors, areas, devices, entities, states, config], prefs, labels, was] = await Promise.all([Promise.all(lists.map((t) => ha.ask(t))), ha.ask('energy/get_prefs').catch(() => null), ha.ask('config/label_registry/list').catch(() => []), read('home', {})]);
    // a home that keeps its rooms here: what was in it before today is not new
    const file = Array.isArray(was.rooms) && !was.since ? { ...was, since: Date.now() } : was; if (file !== was) await write('home', file);
    const ids = shabbatIds(states), config1 = async (id) => ({ entity_id: id, config: (await ha.ask({ type: `${id.split('.')[0]}/config`, entity_id: id }).catch(() => null))?.config ?? null });
    const all = await Promise.all(ids.map(config1)), shabbat = ids.length ? { automations: all.filter((x) => x.entity_id.startsWith('automation.')), scripts: all.filter((x) => x.entity_id.startsWith('script.')) } : null;
    // Home Assistant opens its door before everybody is in: a home read then would be missing rooms, and so would its scenes
    if (config.state !== 'RUNNING' && Date.now() - upSince < 90000) throw new No('starting', 'Home Assistant is still starting');
    const raw = { floors, areas, devices, entities, states, config, prefs, shabbat, labels };
    return { raw, file, home: buildHome(raw, file), at: Date.now() };
  }
  const now = async (fresh = false) => (kept && !fresh && Date.now() - kept.at < 60000 ? kept : (kept = await gather()));

  // ---------- who ----------
  let users = [], usersAt = 0;
  async function who(id) {
    if (Date.now() - usersAt > 60000 || !users.some((u) => u.id === id)) { users = await ha.ask('config/auth/list'); usersAt = Date.now(); }
    const user = users.find((u) => u.id === id && !u.system_generated), access = accessOf(user, await read('people', {}));
    return { id, name: user?.name ?? null, access };
  }
  /** the home as this person has it, and what they may name to Home Assistant */
  async function view(me, fresh) {
    const { home, raw } = await now(fresh), mine = me.access === 'guest' ? guestHome(home, raw.states) : home;
    const ids = new Set(['sun.sun', ...mine.house.items.map((i) => i.id)]);
    return { home: mine, ids, agents: new Set(home.agent && me.access !== 'guest' ? [home.agent.id] : []), services: new Set(home.vacuum?.by === 'dreame' && me.access !== 'guest' ? ['dreame_vacuum.vacuum_clean_segment'] : []) };
  }

  // ---------- scenes ----------
  // Home Assistant holds them: a script each, and an automation for one that has an hour. Here, in scenes.json, is only
  // what Home Assistant has not taken yet (it does not load scripts, or it is on its way up).
  const failed = new Set(), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  let held = null;
  async function load() {
    const { home, raw } = await now(); if (held) return held;
    const own = (platform, prefix) => raw.entities.filter((e) => e.platform === platform && String(e.unique_id).startsWith(prefix));
    const scripts = own('script', PREFIX), clocks = own('automation', AT), get = (kind, key) => ha.rest('GET', `config/${kind}/config/${key}`);
    const [bodies, hours, mine] = await Promise.all([Promise.all(scripts.map((e) => get('script', e.unique_id))), Promise.all(clocks.map((e) => get('automation', e.unique_id))), read('scenes', null)]);
    const there = new Map(scripts.map((e, n) => [e.unique_id, { entity: e.entity_id, body: bodies[n] }])), at = new Map();
    clocks.forEach((e, n) => { const a = hours[n] && fromClock(hours[n]); if (a) at.set(e.unique_id.slice(AT.length), { ...a, entity: e.entity_id, on: raw.states.find((x) => x.entity_id === e.entity_id)?.state !== 'off', body: hours[n] }); });
    const found = [...there].flatMap(([key, x]) => { const f = x.body && fromScript(key, x.body); return f ? [f] : []; });
    // the first time, and a home that kept them here until now: everything is still to be written. After that, a scene that is
    // gone from Home Assistant is gone
    const wait = (mine?.v === 2 ? mine.scenes : mine?.scenes ?? (found.length ? [] : defaults(home))).map((x, n) => ({ ...x, n: x.n ?? n })).filter((x) => mine?.v === 2 || !found.some((f) => scriptId(f.id) === scriptId(x.id)));
    const list = [...found.filter((f) => !wait.some((x) => scriptId(x.id) === scriptId(f.id))), ...wait.map((x) => ({ ...x, edited: false }))].sort((a, b) => a.n - b.n || a.name.localeCompare(b.name, 'he'));
    for (const x of list) { const a = at.get(scriptId(x.id).slice(PREFIX.length)); if (a) { const { body: _b, ...when } = a; x.at = when; } }
    return (held = { list, wait, there, at, v2: mine?.v === 2 });
  }
  const scenes = async () => (await load()).list;
  const shown = ({ n: _n, bold: _b, wait: _w, ...x }) => x;
  const visible = async (me) => { const { home, raw } = await now(), all = (await scenes()).map((x) => (x.at?.entity ? { ...x, at: { ...x.at, last: raw.states.find((e) => e.entity_id === x.at.entity)?.attributes?.last_triggered ?? null } } : x)); if (me.access !== 'guest') return all.map(shown); const { ids } = await view(me), c = controlsOf(home); return all.filter((x) => !x.edited && sceneForGuest(x, ids, resolve(x.steps, c))).map(({ at: _a, ...x }) => shown(x)); };
  const panel = async (home) => { const id = home.house.items.find((i) => i.id.startsWith('alarm_control_panel.'))?.id; return id ? (await ha.snap([id])).get(id) ?? null : null; };
  const entityOf = (there, x) => there.get(scriptId(x.id))?.entity ?? `script.${scriptId(x.id)}`;

  /** What is ours in Home Assistant is brought up to date with the home (a lamp was added to a room). What somebody changed there is theirs. */
  const sync = () => writing(async () => {
    const { home, raw, file } = await now(true); held = null;
    const { list, wait, there, at, v2 } = await load(), c = controlsOf(home), p = await panel(home), left = []; let wrote = false;
    for (const x of list) {
      const key = scriptId(x.id), was = there.get(key)?.body ?? null, mine = wait.includes(x) || wait.some((w) => scriptId(w.id) === key);
      if (x.edited) { failed.delete(x.name); continue; }
      try {
        const body = script(x, c, p, was); let entity = entityOf(there, x);
        if (!same(was, body)) { await ha.rest('POST', `config/script/config/${key}`, body); wrote = true; }
        let up = Boolean(there.get(key)); for (let i = 0; i < 12 && !up; i++) { up = (await ha.snap([entity])).has(entity); if (!up) await new Promise((ok) => setTimeout(ok, 300)); } // the script comes up a moment after it is written
        if (!up) throw new Error('written, and Home Assistant does not load it (is there "script: !include scripts.yaml" in configuration.yaml?)');
        // a voice may start it, unless it turns the alarm off. Said once: after that the choice is the owner's, in Home Assistant
        const voice = voiceSafe(x) && file.voice !== false, heard = await read('voice', {});
        if (heard[key] !== voice) { await ha.ask({ type: 'homeassistant/expose_entity', assistants: ['conversation'], entity_ids: [entity], should_expose: voice }); await write('voice', { ...heard, [key]: voice }); }
        const a = at.get(key.slice(PREFIX.length));
        if (a && !a.edited) { const { by, time, shift, days } = a, next = clock(x, { by, ...(by === 'time' ? { time } : { shift }), days }, entity); if (!same(a.body, { id: AT + key.slice(PREFIX.length), ...next })) { await ha.rest('POST', `config/automation/config/${AT}${key.slice(PREFIX.length)}`, next); wrote = true; } }
        failed.delete(x.name);
      } catch (e) { failed.add(x.name); if (mine) left.push(x); log(`scene ${x.id}:`, e.message); }
    }
    if (!v2 || left.length || wait.length) { await write('scenes', { v: 2, scenes: left.map(({ edited: _e, at: _a, ...x }) => x) }); wrote = true; }
    // Home Assistant's own Hebrew knows lamps and shades and has no words for a scene, so the words are taught to it
    const spoken = file.voice === false ? [] : list.filter((x) => voiceSafe(x) && !failed.has(x.name)), key = `${PREFIX}voice`, path = `config/automation/config/${key}`;
    try {
      const was = await ha.rest('GET', path), put = await read('put', []), body = sentences(spoken);
      if (was && !ours(was)) { /* changed there: theirs now */ }
      else if (!spoken.length) { if (was) await ha.rest('DELETE', path); if (put.includes(key)) await write('put', []); }
      else if (!was && put.includes(key)) { /* thrown out there: not put back */ }
      else { if (!same(was, { id: key, ...body })) await ha.rest('POST', path, body); if (!put.includes(key)) await write('put', [key]); }
    } catch (e) { log('voice:', e.message); }
    if (wrote) held = null;
  });
  let soon = null; const moved = () => { kept = null; held = null; clearTimeout(soon); soon = setTimeout(() => sync().then(() => tell('scenes')).catch((e) => { if (e.code === 'starting') { soon = setTimeout(moved, 3000); return; } log('scenes:', e.message); }), 2500); };
  /** kept here first, so that nothing is lost, and then written into the house */
  async function save(me, m) {
    lives(me); const x = clean(m.scene); if (!x) throw new No('bad');
    await turn(async () => { held = null; const { list, wait } = await load(), was = list.find((y) => scriptId(y.id) === scriptId(x.id)); if (was?.edited && !m.take) throw new No('edited'); await write('scenes', { v: 2, scenes: [...wait.filter((y) => scriptId(y.id) !== scriptId(x.id)).map(({ edited: _e, at: _a, ...y }) => y), { ...x, n: was?.n ?? Math.max(-1, ...list.map((y) => y.n)) + 1 }] }); held = null; });
    await sync(); tell('scenes'); return { stored: !failed.has(x.name) };
  }
  async function drop(me, m) {
    lives(me); const key = scriptId(m.scene_id), at = AT + key.slice(PREFIX.length);
    await writing(async () => { held = null; const { wait, there, at: hours } = await load(); if (hours.has(key.slice(PREFIX.length))) await ha.rest('DELETE', `config/automation/config/${at}`); if (there.has(key)) await ha.rest('DELETE', `config/script/config/${key}`); await write('scenes', { v: 2, scenes: wait.filter((y) => scriptId(y.id) !== key).map(({ edited: _e, at: _a, ...y }) => y) }); held = null; });
    for (let i = 0; i < 20; i++) { kept = null; if (!(await now()).raw.entities.some((e) => e.platform === 'script' && e.unique_id === key)) break; await new Promise((ok) => setTimeout(ok, 200)); }
    await sync(); tell('scenes'); return {};
  }
  /** the hour a scene runs by itself; null takes it away */
  async function when(me, m) {
    lives(me); const at = m.at === null ? null : cleanAt(m.at); if (m.at !== null && !at) throw new No('bad');
    await writing(async () => {
      kept = null; held = null; const { list, there, at: hours } = await load(), x = list.find((y) => y.id === m.scene_id); if (!x || !there.has(scriptId(x.id))) throw new No('not_found');
      if (at && !clockSafe(x)) throw new No('not_allowed');
      const id = scriptId(x.id).slice(PREFIX.length), was = hours.get(id), path = `config/automation/config/${AT}${id}`;
      if (was?.edited && !m.take) throw new No('edited');
      if (!at) { if (was) await ha.rest('DELETE', path); }
      else { await ha.rest('POST', path, clock(x, at, entityOf(there, x))); if (was && !was.on) await ha.call('automation.turn_on', { entity_id: was.entity }); }
      for (let i = 0; i < 20; i++) { kept = null; if ((await now()).raw.entities.some((e) => e.platform === 'automation' && e.unique_id === AT + id) === Boolean(at)) break; await new Promise((ok) => setTimeout(ok, 200)); }
      held = null;
    });
    tell('scenes'); return {};
  }

  const undos = new Map();
  async function run(me, { scene_id: id, scene: loose, code }) {
    const { home } = await now(), c = controlsOf(home), { list, there: house } = await load(), stored = id ? list.find((s) => s.id === id) : null, s = stored ?? clean(loose);
    if (!s) throw new No('not_found');
    // changed in Home Assistant: what it does is known there, so it is started, and there is nothing here to take back
    if (s.edited) { if (me.access === 'guest') throw new No('not_allowed'); await ha.call('script.turn_on', { entity_id: entityOf(house, s) }); return { undo: null, changed: [], alarm: null, by: 'script' }; }
    const r = resolve(s.steps, c);
    if (me.access === 'guest' && !sceneForGuest(s, (await view(me)).ids, r)) throw new No('not_allowed');
    const p = r.alarm ? await panel(home) : null, alarm = alarmOf(s.steps, c, p), states = await ha.snap(r.things.map((t) => t.entityId)), ids = changes(s.steps, c, states);
    const key = randomBytes(9).toString('base64url'); undos.set(key, { by: me.id, was: before(ids, states) }); setTimeout(() => undos.delete(key), 120000).unref();
    const guard = async () => { try { await ha.call(`alarm_control_panel.${alarm.service}`, { entity_id: alarm.entityId }, { code: String(code ?? '') }); return 'ok'; } catch { return 'failed'; } };
    let word = null;
    if (alarm?.code && alarm.to === 'disarm') word = await guard();
    const there = stored && !failed.has(s.name) && house.has(scriptId(s.id));
    const as = entityOf(house, s), plainly = `script.${scriptId(s.id)}`;
    // by its own name it is waited for; renamed in Home Assistant, it is started
    if (there) await ha.call(as === plainly ? as : 'script.turn_on', as === plainly ? null : { entity_id: as }, {}, 120000); else await ha.ask({ type: 'execute_script', sequence: sequence(s.steps, c, p) }, 120000);
    if (alarm?.code && alarm.to !== 'disarm') word = await guard();
    return { undo: ids.length ? key : null, changed: ids, alarm: word, by: there ? 'script' : 'sequence' };
  }
  async function undo(me, { undo: key, only }) {
    const u = undos.get(key); if (!u || u.by !== me.id) throw new No('not_found'); undos.delete(key);
    const entities = Array.isArray(only) ? Object.fromEntries(Object.entries(u.was).filter(([id]) => only.includes(id))) : u.was;
    if (Object.keys(entities).length) await ha.call('scene.apply', null, { entities });
    return {};
  }

  // ---------- how the house is doing ----------
  let last = null;
  async function check(fresh = true) {
    const { home, raw } = await now(fresh), soft = (m) => ha.ask(m).catch(() => null);
    const [manifests, backup, issues, entries, disk] = await Promise.all([soft('manifest/list'), soft('backup/info'), soft('repairs/list_issues'), soft('config_entries/get'), statfs(dir).then((s) => ({ free: s.bavail * s.bsize })).catch(() => null)]);
    last = health({ home, states: raw.states, entities: raw.entities, devices: raw.devices, manifests: manifests ?? [], backup, issues: issues?.issues ?? [], entries: entries ?? [], disk, version: ha.version, tested, scenes: { failed: [...failed] } });
    return { ...last, text: report(last, home, { spello: versions.spello, ha: ha.version }) };
  }
  /** once an hour: what is new and matters is said in Home Assistant's notifications, once; what passed is taken down */
  async function watch() {
    try {
      const h = await check(), said = await read('told', []), today = alerts(h), keys = today.map((c) => c.key);
      for (const c of today) if (!said.includes(c.key)) await ha.call('persistent_notification.create', null, { notification_id: `spello_${c.key}`, title: `Spello · ${c.title}`, message: [c.sub, ...c.items.slice(0, 8).map((i) => `- ${i.name}${i.note ? `: ${i.note}` : ''}`)].filter(Boolean).join('\n') });
      for (const k of said) if (!keys.includes(k)) await ha.call('persistent_notification.dismiss', null, { notification_id: `spello_${k}` });
      if (JSON.stringify(said) !== JSON.stringify(keys)) await write('told', keys);
      tell('health');
    } catch (e) { log('checking on the house:', e.message); }
    await update().catch((e) => log('updating:', e.message));
  }
  /** at three in the night, if the owner asked for it: Home Assistant is brought to the newest version Spello was tested with */
  async function update() {
    const u = await read('updates', {}); if (!u.on) return;
    const { raw } = await now(true), hour = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: raw.config.time_zone ?? 'Asia/Jerusalem' }).slice(0, 2)), busy = raw.states.some((x) => x.entity_id.startsWith('alarm_control_panel.') && ['pending', 'triggered', 'arming'].includes(x.state));
    const to = nextCore({ states: raw.states, entities: raw.entities, tested, hour: Number(process.env.SPELLO_HOUR ?? hour), busy }); if (!to || u.tried === to.to) return; // one that did not take is not tried again every night
    await write('updates', { ...u, tried: to.to, from: to.from, at: Date.now() }); log(`updating Home Assistant ${to.from} -> ${to.to}, after a backup`);
    await ha.call('update.install', { entity_id: to.entity }, { backup: true, ...(to.exact ? { version: to.to } : {}) }, 30 * 60000);
  }

  // ---------- letting help in ----------
  // A login of its own in Home Assistant, made when the owner asks and gone when the time is up. The password is said once.
  let ending = null;
  const helpers = async () => (await ha.ask('config/auth/list')).filter((u) => u.name === HELPER && !u.system_generated);
  async function sweep(keep) { for (const u of await helpers()) if (u.id !== keep) { await ha.ask({ type: 'config/auth/delete', user_id: u.id }); log('support access closed'); } usersAt = 0; }
  const expire = () => turn(async () => { const s = await read('support', null), live = s && s.until > Date.now(); await sweep(live ? s.id : null); clearTimeout(ending); if (live) ending = setTimeout(() => expire().catch((e) => log('support:', e.message)), Math.min(s.until - Date.now() + 500, 2 ** 31 - 1)); else if (s) await write('support', null); });
  const address = async () => { const { raw } = await now(), c = await ha.ask('cloud/status').catch(() => null); return raw.config.external_url ?? (c?.remote_connected && c.remote_domain ? `https://${c.remote_domain}` : null); };
  const support = async () => { const s = await read('support', null); return { open: Boolean(s && s.until > Date.now()), until: s?.until ?? null, address: await address() }; };
  const letIn = (hours) => turn(async () => {
    const h = [2, 24, 72].includes(hours) ? hours : 24; await sweep(null);
    const letters = 'abcdefghjkmnpqrstuvwxyz23456789', word = (n) => Array.from({ length: n }, () => letters[randomInt(letters.length)]).join('');
    const username = `spello-${word(5)}`, password = [word(5), word(5), word(5), word(5)].join('-');
    const { user } = await ha.ask({ type: 'config/auth/create', name: HELPER, group_ids: ['system-admin'], local_only: false });
    await write('support', { id: user.id, until: Date.now() + h * 3600e3 });
    try { await ha.ask({ type: 'config/auth_provider/homeassistant/create', user_id: user.id, username, password }); } catch (e) { await sweep(null); await write('support', null); throw e; }
    log(`support access open for ${h} hours`); setTimeout(() => expire().catch(() => {}), 0);
    return { username, password };
  });

  // ---------- setting up ----------
  /** a relay that feeds a lamp is told so in Home Assistant's own way ("show as"), and is a light everywhere */
  async function asLight(l) {
    const f = await ha.rest('POST', 'config/config_entries/flow', { handler: 'switch_as_x' }), r = await ha.rest('POST', `config/config_entries/flow/${f.flow_id}`, { entity_id: l.entity_id, target_domain: 'light', invert: false });
    let made = null; for (let i = 0; i < 15 && !made; i++) { made = (await ha.ask('config/entity_registry/list')).find((e) => e.config_entry_id === r.result?.entry_id); if (!made) await new Promise((ok) => setTimeout(ok, 200)); }
    if (!made) throw new Error('Home Assistant did not make the light');
    // with no room of its own it goes where its device goes, also when somebody moves that in Home Assistant
    if (l.area || typeof l.name === 'string') await ha.ask({ type: 'config/entity_registry/update', entity_id: made.entity_id, ...(l.area ? { area_id: l.area } : {}), ...(typeof l.name === 'string' ? { name: l.name } : {}) });
  }
  async function plan(want) { const { raw, file } = await now(true); return planSetup(want, raw, file); }
  const apply = (want) => turn(async () => {
    const p = await plan(want); let done = 0;
    const lights = [];
    for (const { ask, say } of p.steps) {
      const areas = await ha.ask('config/area_registry/list'), floors = await ha.ask('config/floor_registry/list'), { $area, $floor, ...msg } = ask;
      const id = (list, name, key) => list.find((x) => x.name.trim().toLowerCase() === String(name).trim().toLowerCase())?.[key] ?? null;
      try {
        if (msg.type === '$light') { lights.push({ ...msg, area: id(areas, $area, 'area_id') }); done++; continue; }
        await ha.ask({ ...msg, ...($area ? { area_id: id(areas, $area, 'area_id') } : {}), ...($floor ? { floor_id: id(floors, $floor, 'floor_id') } : {}) }); done++;
      } catch (e) { p.problems.push(`${say}: ${e.message}`); }
    }
    for (const l of lights) await asLight(l).catch((e) => p.problems.push(`${l.entity_id}: ${e.message}`));
    await write('home', settle(p.file, await ha.ask('config/area_registry/list'))); kept = null;
    return { done, problems: p.problems };
  });

  const adding = joining({ ha, now, read, write, turn, moved: () => moved(), asLight, owner, hands, No, log });

  let first = null;
  // ---------- the words ----------
  const words = {
    ...adding.words,
    'spello/scenes': (me) => visible(me),
    'spello/scene/save': save,
    'spello/scene/delete': drop,
    'spello/scene/at': when,
    'spello/scene/run': run,
    'spello/scene/undo': undo,
    // a small thing the household chose once, the same on every screen
    async 'spello/keep'(me, m) { if (!['energy_rate'].includes(m.key)) throw new No('bad'); const all = await read('kept', {}); if (!('value' in m)) return all[m.key] ?? null; lives(me); if (JSON.stringify(m.value ?? null).length > 2000) throw new No('bad'); await turn(async () => write('kept', { ...(await read('kept', {})), [m.key]: m.value })); return m.value; },
    /** opens what the code keeps, on this screen and for a while */
    async 'spello/code'(me, m) { lives(me); const r = await code.enter(m.code, me.id); if (r.wait) throw new No('wait', String(r.wait)); if (r.wrong) throw new No('wrong'); return r; },
    async 'spello/code/set'(me, m) { owner(me); if (m.code !== null && !proper(m.code)) throw new No('bad'); await turn(() => code.change(m.code)); tell('code'); return m.code === null ? { key: null, until: 0 } : code.enter(m.code, me.id); },
    async 'spello/health'(me) { owner(me); return check(); },
    async 'spello/people'(me) { owner(me); const p = await read('people', {}); users = await ha.ask('config/auth/list'); usersAt = Date.now(); return users.filter((u) => !u.system_generated && u.is_active && u.name !== HELPER).map((u) => ({ id: u.id, name: u.name, access: accessOf(u, p), chosen: isAdmin(u) || u.id in p, fixed: isAdmin(u), me: u.id === me.id })); },
    async 'spello/people/set'(me, m) {
      owner(me); if (!GROUP[m.access]) throw new No('bad');
      const u = (await ha.ask('config/auth/list')).find((x) => x.id === m.user_id && !x.system_generated); if (!u || isAdmin(u)) throw new No('not_allowed');
      await ha.ask({ type: 'config/auth/update', user_id: u.id, group_ids: [GROUP[m.access]] });
      await turn(async () => write('people', { ...(await read('people', {})), [u.id]: m.access })); usersAt = 0; tell('people', u.id); return {};
    },
    async 'spello/updates'(me, m) { owner(me); if ('on' in m) await turn(async () => write('updates', { ...(await read('updates', {})), on: Boolean(m.on), ...(m.on ? { tried: null } : {}) })); const u = await read('updates', {}); return { on: Boolean(u.on), version: ha.version, tested: tested.to, last: u.at ? { from: u.from, to: u.tried, at: u.at, took: ha.version === u.tried } : null }; },
    async 'spello/support'(me) { owner(me); return support(); },
    async 'spello/support/open'(me, m) { owner(me); const login = await letIn(Number(m.hours)); return { ...(await support()), login }; },
    async 'spello/support/close'(me) { owner(me); await write('support', null); await expire(); return support(); },
    async 'spello/setup/plan'(me, m) { owner(me); const p = await plan(m.file); return { steps: p.steps.map((s) => s.say), problems: p.problems, alone: Boolean(p.alone), rooms: m.file?.rooms?.length ?? 0 }; },
    async 'spello/setup/apply'(me, m) { owner(me); const r = await apply(m.file); moved(); return r; },
  };
  return {
    who, view, moved,
    async up() { upSince = Date.now(); moved(); await expire(); clearTimeout(first); first = setTimeout(watch, 120000).unref(); },
    hourly: setInterval(() => { if (ha.connected) void watch(); }, 3600e3).unref(),
    has: (type) => type in words,
    /** who this is, and whether the code was given on the screen that asks */
    async answer(me, { key, ...m }) { const coded = await code.set(); return words[m.type]({ ...me, coded, open: coded && code.opens(key, me.id, LOOKS.has(m.type)) }, m); },
    coded: () => code.set(),
    /** forgotten: whoever runs Home Assistant turns on `reset_manager_code` in the app's settings there, once */
    async forgot(yes) { const f = await read('flags', {}); if (Boolean(f.reset) === Boolean(yes)) return; if (yes) { await code.change(null); log('the manager\'s code was cleared, as asked in Home Assistant'); } await write('flags', { ...f, reset: Boolean(yes) }); },
    news: async (me) => ({ scenes: await visible(me), access: me.access, code: await code.set(), ...(me.access === 'guest' ? {} : { rooms: await adding.count() }), health: me.access === 'owner' ? last?.tone ?? null : null }),
  };
}
