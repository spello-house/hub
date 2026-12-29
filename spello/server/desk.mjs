// What the hub itself answers: the home, its scenes, who may do what, how the house is doing, letting help in, and setting
// a home up. Everything is kept in the app's own folder on the box, which Home Assistant's backup takes with it.
import { randomBytes, randomInt } from 'node:crypto';
import { mkdir, readFile, rename, statfs, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { buildHome } from './home.mjs';
import { shabbatIds } from './features.mjs';
import { alerts, health, report } from './health.mjs';
import { GROUP, accessOf, guestHome, isAdmin, sceneForGuest } from './people.mjs';
import { PREFIX, alarmOf, before, changes, clean, defaults, script, scriptId, sentences, sequence, voiceSafe } from './scenes.mjs';
import { planSetup, settle } from './setup.mjs';
import { controlsOf, resolve } from './steps.mjs';

const HELPER = 'Spello · תמיכה';
export class No extends Error { constructor(code, message) { super(message ?? code); this.code = code; } }

export function desk({ ha, homeFile, versions, tested, log, tell }) {
  const dir = dirname(homeFile), at = (name) => (name === 'home' ? homeFile : join(dir, `${name}.json`));
  const read = async (name, or) => { try { return JSON.parse(await readFile(at(name), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') log(`${name}.json is not readable, going on without it:`, e.message); return or; } };
  const write = async (name, v) => { await mkdir(dir, { recursive: true }); const t = `${at(name)}.new`; await writeFile(t, JSON.stringify(v, null, 1)); await rename(t, at(name)); };
  // one change at a time: two phones that save together do not write over each other
  const queue = () => { let line = Promise.resolve(); return (f) => { const r = line.then(f); line = r.catch(() => {}); return r; }; };
  const turn = queue(), writing = queue(); // writing the scenes into Home Assistant takes its time, and holds up nobody else

  // ---------- the home ----------
  let kept = null, upSince = Date.now();
  async function gather() {
    const lists = ['config/floor_registry/list', 'config/area_registry/list', 'config/device_registry/list', 'config/entity_registry/list', 'get_states', 'get_config'];
    const [[floors, areas, devices, entities, states, config], prefs, file] = await Promise.all([Promise.all(lists.map((t) => ha.ask(t))), ha.ask('energy/get_prefs').catch(() => null), read('home', {})]);
    const ids = shabbatIds(states), config1 = async (id) => ({ entity_id: id, config: (await ha.ask({ type: `${id.split('.')[0]}/config`, entity_id: id }).catch(() => null))?.config ?? null });
    const all = await Promise.all(ids.map(config1)), shabbat = ids.length ? { automations: all.filter((x) => x.entity_id.startsWith('automation.')), scripts: all.filter((x) => x.entity_id.startsWith('script.')) } : null;
    // Home Assistant opens its door before everybody is in: a home read then would be missing rooms, and so would its scenes
    if (config.state !== 'RUNNING' && Date.now() - upSince < 90000) throw new No('starting', 'Home Assistant is still starting');
    const raw = { floors, areas, devices, entities, states, config, prefs, shabbat };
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
  const failed = new Set();
  const scenes = async (home) => (await read('scenes', null))?.scenes ?? defaults(home);
  const visible = async (me) => { const { home } = await now(), all = await scenes(home); if (me.access !== 'guest') return all; const { ids } = await view(me), c = controlsOf(home); return all.filter((s) => sceneForGuest(s, ids, resolve(s.steps, c))); };
  const panel = async (home) => { const id = home.house.items.find((i) => i.id.startsWith('alarm_control_panel.'))?.id; return id ? (await ha.snap([id])).get(id) ?? null : null; };
  const settled = new Map();
  /** every scene of the app is a script in Home Assistant; what is already as it should be is left alone */
  const sync = () => writing(async () => {
    const { home, raw, file } = await now(true), list = await scenes(home), c = controlsOf(home), p = await panel(home), want = new Set(list.map((s) => scriptId(s.id)));
    for (const s of list) {
      const key = scriptId(s.id), body = script(s, c, p), text = JSON.stringify(body), voice = voiceSafe(s) && file.voice !== false;
      if (settled.get(key) === text + voice) continue;
      try {
        const was = await ha.rest('GET', `config/script/config/${key}`);
        if (JSON.stringify(was) !== text) await ha.rest('POST', `config/script/config/${key}`, body);
        const id = `script.${key}`;
        let up = false; for (let i = 0; i < 12 && !up; i++) { up = (await ha.snap([id])).has(id); if (!up) await new Promise((r) => setTimeout(r, 300)); } // the script comes up a moment after it is written
        if (!up) throw new Error('written, and Home Assistant does not load it (is there "script: !include scripts.yaml" in configuration.yaml?)');
        // a voice may start it, unless it turns the alarm off. Said once: after that the choice is the owner's, in Home Assistant
        const heard = await read('voice', {});
        if (heard[key] !== voice) { await ha.ask({ type: 'homeassistant/expose_entity', assistants: ['conversation'], entity_ids: [id], should_expose: voice }); await write('voice', { ...heard, [key]: voice }); }
        settled.set(key, text + voice); failed.delete(s.name);
      } catch (e) { failed.add(s.name); log(`scene ${s.id}:`, e.message); }
    }
    for (const e of raw.entities) if (e.platform === 'script' && String(e.unique_id).startsWith(PREFIX) && !want.has(e.unique_id)) { await ha.rest('DELETE', `config/script/config/${e.unique_id}`).catch((x) => log('scene not removed:', x.message)); settled.delete(e.unique_id); }
    // Home Assistant's own Hebrew knows lamps and shades and has no words for a scene, so the words are taught to it
    const spoken = file.voice === false ? [] : list.filter((s) => voiceSafe(s) && !failed.has(s.name)), body = sentences(spoken), text = JSON.stringify(body);
    if (settled.get('voice') !== text) try {
      const path = `config/automation/config/${PREFIX}voice`, was = await ha.rest('GET', path);
      if (spoken.length ? JSON.stringify(was) !== JSON.stringify({ id: `${PREFIX}voice`, ...body }) : was) await ha.rest(spoken.length ? 'POST' : 'DELETE', path, spoken.length ? body : undefined);
      settled.set('voice', text);
    } catch (e) { log('voice:', e.message); }
  });
  let soon = null; const moved = () => { kept = null; clearTimeout(soon); soon = setTimeout(() => sync().catch((e) => { if (e.code === 'starting') { soon = setTimeout(moved, 3000); return; } log('scenes:', e.message); }), 2500); };

  const undos = new Map();
  async function run(me, { scene_id: id, scene: loose, code }) {
    const { home } = await now(), c = controlsOf(home), stored = id ? (await scenes(home)).find((s) => s.id === id) : null, s = stored ?? clean(loose);
    if (!s) throw new No('not_found');
    const r = resolve(s.steps, c);
    if (me.access === 'guest' && !sceneForGuest(s, (await view(me)).ids, r)) throw new No('not_allowed');
    const p = r.alarm ? await panel(home) : null, alarm = alarmOf(s.steps, c, p), states = await ha.snap(r.things.map((t) => t.entityId)), ids = changes(s.steps, c, states);
    const key = randomBytes(9).toString('base64url'); undos.set(key, { by: me.id, was: before(ids, states) }); setTimeout(() => undos.delete(key), 120000).unref();
    const guard = async () => { try { await ha.call(`alarm_control_panel.${alarm.service}`, { entity_id: alarm.entityId }, { code: String(code ?? '') }); return 'ok'; } catch { return 'failed'; } };
    let word = null;
    if (alarm?.code && alarm.to === 'disarm') word = await guard();
    const script_ = `script.${scriptId(s.id)}`, there = stored && !failed.has(s.name) && settled.has(scriptId(s.id));
    if (there) await ha.call(script_, null, {}, 120000); else await ha.ask({ type: 'execute_script', sequence: sequence(s.steps, c, p) }, 120000);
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
    // a relay that feeds a lamp is told so in Home Assistant's own way ("show as"), and is a light everywhere
    for (const l of lights) try {
      const f = await ha.rest('POST', 'config/config_entries/flow', { handler: 'switch_as_x' });
      const r = await ha.rest('POST', `config/config_entries/flow/${f.flow_id}`, { entity_id: l.entity_id, target_domain: 'light', invert: false });
      const made = (await ha.ask('config/entity_registry/list')).find((e) => e.config_entry_id === r.result?.entry_id);
      if (made) await ha.ask({ type: 'config/entity_registry/update', entity_id: made.entity_id, area_id: l.area, ...(l.name ? { name: l.name } : {}) });
    } catch (e) { p.problems.push(`${l.entity_id}: ${e.message}`); }
    await write('home', settle(p.file, await ha.ask('config/area_registry/list'))); kept = null;
    return { done, problems: p.problems };
  });

  let first = null;
  // ---------- the words ----------
  const owner = (me) => { if (me.access !== 'owner') throw new No('not_allowed'); }, lives = (me) => { if (me.access === 'guest') throw new No('not_allowed'); };
  const words = {
    'spello/scenes': (me) => visible(me),
    async 'spello/scene/save'(me, m) { lives(me); const s = clean(m.scene); if (!s) throw new No('bad'); await turn(async () => { const { home } = await now(), all = await scenes(home); await write('scenes', { v: 1, scenes: all.some((x) => x.id === s.id) ? all.map((x) => (x.id === s.id ? s : x)) : [...all, s] }); }); await sync(); tell('scenes'); return { stored: !failed.has(s.name) }; },
    async 'spello/scene/delete'(me, m) { lives(me); await turn(async () => { const { home } = await now(); await write('scenes', { v: 1, scenes: (await scenes(home)).filter((x) => x.id !== m.scene_id) }); }); await sync(); tell('scenes'); return {}; },
    'spello/scene/run': run,
    'spello/scene/undo': undo,
    // a small thing the household chose once, the same on every screen
    async 'spello/keep'(me, m) { if (!['energy_rate'].includes(m.key)) throw new No('bad'); const all = await read('kept', {}); if (!('value' in m)) return all[m.key] ?? null; lives(me); if (JSON.stringify(m.value ?? null).length > 2000) throw new No('bad'); await turn(async () => write('kept', { ...(await read('kept', {})), [m.key]: m.value })); return m.value; },
    async 'spello/health'(me) { owner(me); return check(); },
    async 'spello/people'(me) { owner(me); const p = await read('people', {}); users = await ha.ask('config/auth/list'); usersAt = Date.now(); return users.filter((u) => !u.system_generated && u.is_active && u.name !== HELPER).map((u) => ({ id: u.id, name: u.name, access: accessOf(u, p), chosen: isAdmin(u) || u.id in p, fixed: isAdmin(u), me: u.id === me.id })); },
    async 'spello/people/set'(me, m) {
      owner(me); if (!GROUP[m.access]) throw new No('bad');
      const u = (await ha.ask('config/auth/list')).find((x) => x.id === m.user_id && !x.system_generated); if (!u || isAdmin(u)) throw new No('not_allowed');
      await ha.ask({ type: 'config/auth/update', user_id: u.id, group_ids: [GROUP[m.access]] });
      await turn(async () => write('people', { ...(await read('people', {})), [u.id]: m.access })); usersAt = 0; tell('people', u.id); return {};
    },
    async 'spello/support'(me) { owner(me); return support(); },
    async 'spello/support/open'(me, m) { owner(me); const login = await letIn(Number(m.hours)); return { ...(await support()), login }; },
    async 'spello/support/close'(me) { owner(me); await write('support', null); await expire(); return support(); },
    async 'spello/setup/plan'(me, m) { owner(me); const p = await plan(m.file); return { steps: p.steps.map((s) => s.say), problems: p.problems, alone: Boolean(p.alone), rooms: m.file?.rooms?.length ?? 0 }; },
    async 'spello/setup/apply'(me, m) { owner(me); const r = await apply(m.file); moved(); return r; },
  };
  return {
    who, view, moved,
    async up() { upSince = Date.now(); kept = null; settled.clear(); moved(); await expire(); clearTimeout(first); first = setTimeout(watch, 120000).unref(); },
    hourly: setInterval(() => { if (ha.connected) void watch(); }, 3600e3).unref(),
    has: (type) => type in words,
    answer: (me, m) => words[m.type](me, m),
    news: async (me) => ({ scenes: await visible(me), access: me.access, health: me.access === 'owner' ? last?.tone ?? null : null }),
  };
}
