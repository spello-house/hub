// Connecting something new, from inside Spello. Home Assistant asks the questions: every integration is a short run of
// steps in one shape (a form, a choice, a wait). One screen of ours shows that shape, so there is no screen per maker to
// look after. What does not fit the shape is said to be out of reach, and never half done. Pure: desk.mjs does the talking.

/** the names people here use, and what Home Assistant calls them */
export const BRANDS = [
  { handler: 'ring', name: 'Ring', say: 'רינג פעמון מצלמה' }, { handler: 'tuya', name: 'Tuya / Smart Life', say: 'טויה סמארט לייף' }, { handler: 'switcher_kis', name: 'Switcher', say: "סוויצ'ר סוויצר דוד" }, { handler: 'sensibo', name: 'Sensibo', say: 'סנסיבו מזגן' },
  { handler: 'electrasmart', name: 'Electra', say: 'אלקטרה מזגן' }, { handler: 'shelly', name: 'Shelly', say: 'שלי' }, { handler: 'webostv', name: 'טלוויזיה של LG', say: 'אל גי lg טלוויזיה' }, { handler: 'samsungtv', name: 'טלוויזיה של Samsung', say: 'סמסונג טלוויזיה' },
  { handler: 'roborock', name: 'Roborock', say: 'רובורוק שואב' }, { handler: 'sonos', name: 'Sonos', say: 'סונוס רמקול' }, { handler: 'hue', name: 'Philips Hue', say: 'פיליפס היו תאורה' }, { handler: 'cast', name: 'Google Cast', say: 'גוגל כרומקאסט רמקול נסט' },
  { handler: 'lg_thinq', name: 'LG ThinQ', say: 'אל גי lg מכונת כביסה מקרר' }, { handler: 'smartthings', name: 'Samsung SmartThings', say: 'סמסונג סמארטת׳ינגס' }, { handler: 'home_connect', name: 'Bosch / Siemens (Home Connect)', say: 'בוש סימנס מדיח כביסה' }, { handler: 'miele', name: 'Miele', say: 'מילה מיאלה' },
  { handler: 'xiaomi_miio', name: 'Xiaomi', say: 'שיאומי' }, { handler: 'tplink', name: 'TP-Link Tapo / Kasa', say: 'טי פי לינק טאפו' }, { handler: 'reolink', name: 'Reolink', say: 'ריאולינק מצלמה' }, { handler: 'apple_tv', name: 'Apple TV', say: 'אפל' },
  { handler: 'androidtv_remote', name: 'Android TV', say: 'אנדרואיד שיאומי טלוויזיה סוני' }, { handler: 'daikin', name: 'Daikin', say: 'דייקין מזגן' }, { handler: 'melcloud', name: 'Mitsubishi Electric', say: 'מיצובישי מיטסובישי מזגן' }, { handler: 'gree', name: 'Gree', say: 'גרי מזגן' },
  { handler: 'tami4', name: 'Tami4', say: 'תמי 4 תמי4 מים' }, { handler: 'broadlink', name: 'BroadLink', say: 'ברודלינק שלט' }, { handler: 'yeelight', name: 'Yeelight', say: 'ילייט' }, { handler: 'nest', name: 'Google Nest', say: 'נסט גוגל' }, { handler: 'netatmo', name: 'Netatmo', say: 'נטאטמו' }, { handler: 'overkiz', name: 'Somfy', say: 'סומפי תריס' },
];
const POPULAR = 8;
/** before the first question, what to have at hand. Only what is known of that maker */
export const GUIDE = {
  tuya: 'באפליקציה Smart Life או Tuya Smart: לשונית "אני", גלגל השיניים, "חשבון ואבטחה", ושם "קוד משתמש". אחר כך יופיע כאן ברקוד, וסורקים אותו מתוך אותה אפליקציה. כדאי לפתוח את Spello בטאבלט או במחשב, כדי שהטלפון יהיה פנוי לסרוק.',
  sensibo: 'המפתח נמצא בחשבון שלך באתר: home.sensibo.com/me/api.',
  ring: 'אותם מייל וסיסמה כמו באפליקציה של Ring. אחריהם יגיע קוד להודעה.',
};
const WORDS = {
  username: 'שם משתמש', user: 'שם משתמש', login: 'שם משתמש', email: 'מייל', password: 'סיסמה', host: 'כתובת ברשת הביתית', ip_address: 'כתובת ברשת הביתית', ip: 'כתובת ברשת הביתית', address: 'כתובת', port: 'פורט', api_key: 'מפתח API', api_token: 'מפתח API', token: 'מפתח גישה', access_token: 'מפתח גישה',
  pin: 'קוד PIN', pin_code: 'קוד PIN', code: 'קוד', user_code: 'קוד משתמש', '2fa': 'הקוד שקיבלת', otp: 'הקוד שקיבלת', verification_code: 'הקוד שקיבלת', otp_code: 'הקוד שקיבלת', phone: 'טלפון', phone_number: 'טלפון', name: 'שם', country: 'מדינה', region: 'אזור', url: 'כתובת', device: 'מכשיר', mac: 'כתובת MAC', ssl: 'חיבור מוצפן', verify_ssl: 'לבדוק את אישור האבטחה', tls: 'חיבור מוצפן', broker: 'כתובת השרת', model: 'דגם', type: 'סוג', discovery: 'לזהות מכשירים לבד', brand: 'מותג', zip_code: 'מיקוד', language: 'שפה', country_code: 'מדינה', connection_type: 'סוג החיבור', protocol: 'פרוטוקול', serial: 'מספר סידורי', serial_number: 'מספר סידורי', id: 'מזהה', more_options: 'אפשרויות נוספות', timeout: 'זמן המתנה', server: 'שרת',
};
const ERRORS = { cannot_connect: 'אין תשובה מהמכשיר. בדוק שהוא דולק ומחובר לאותה רשת', timeout_connect: 'אין תשובה מהמכשיר. נסה שוב', timeout: 'אין תשובה. נסה שוב', invalid_auth: 'הפרטים לא נכונים', login_error: 'הכניסה לא הצליחה. נסה שוב', invalid_host: 'הכתובת לא נכונה', wrong_host: 'הכתובת לא נכונה', invalid_code: 'הקוד לא נכון', invalid_pin: 'הקוד לא נכון', unknown: 'משהו לא הסתדר. נסה שוב' };
const ENDS = { already_configured: 'כבר מחובר', already_configured_device: 'כבר מחובר', already_configured_account: 'החשבון הזה כבר מחובר', single_instance_allowed: 'כבר מחובר', already_in_progress: 'החיבור הזה כבר פתוח, אולי במסך אחר', no_devices_found: 'לא נמצא מכשיר כזה ברשת. בדוק שהוא דולק ומחובר לאותו Wi-Fi', cannot_connect: 'אין תשובה מהמכשיר', not_supported: 'הדגם הזה לא נתמך', reauth_successful: 'מחובר שוב', reconfigure_successful: 'עודכן' };
/** what ended well, though no new connection was made */
const FINE = new Set(['already_configured', 'already_configured_device', 'already_configured_account', 'reauth_successful', 'reconfigure_successful']);

/** the maker wants a sign-in on its own site, which comes back to an address of Home Assistant and not to ours */
const SITE = new Set(['oauth_implementation_unavailable', 'missing_credentials', 'missing_configuration', 'no_url_available', 'authorize_url_timeout', 'oauth2_error', 'cloud_not_enabled']);
/** said our way even where Home Assistant has Hebrew for it: "host" is nobody's word */
const PLAIN = new Set(['host', 'ip_address', 'ip', 'api_key', 'api_token']);
const ADDRESS = 'נראית כמו 192.168.1.50, ומופיעה באפליקציה של המכשיר, בהגדרות הרשת.';

const hebrew = (t) => /[\u0590-\u05ff]/.test(t ?? '');
/** words of Home Assistant, made plain: its links and marks are for its own pages */
const plain = (t, fill = {}) => String(t ?? '').replace(/\{(\w+)\}/g, (_, k) => String(fill?.[k] ?? '')).replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '').replace(/[*_`#]{1,3}(?=\S)|(?<=\S)[*_`]{1,3}/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

const SECRET = /pass(word|phrase|wd)?$|secret|^pin|_pin$/;
const KINDS = { text: 'text', select: 'choice', boolean: 'yes', number: 'number', qr_code: 'qr', constant: 'note', time: 'time', country: 'country', language: 'language' };
/** One question of a form, or null for one that can be left out. `beyond`: it is needed, and it is not a question this screen can ask */
function field(f, step, t) {
  const sel = f.selector && Object.entries(f.selector)[0], [st, conf] = sel ? [sel[0], sel[1] ?? {}] : [null, {}], required = Boolean(f.required), now = f.description?.suggested_value ?? f.default ?? null;
  const one = { key: f.name, required, value: SECRET.test(f.name) || conf.type === 'password' ? null : now, label: t.label(step, f.name), hint: t.hint(step, f.name) };
  const skip = () => (required && now === null ? { ...one, kind: 'beyond' } : null);
  if (f.type === 'expandable') { const inside = (f.schema ?? []).map((x) => field(x, step, { label: (s, k) => t.label(s, k, f.name), hint: (s, k) => t.hint(s, k, f.name), option: t.option })).filter(Boolean); return inside.length ? { ...one, kind: 'group', open: f.expanded !== false, fields: inside } : null; }
  const opts = (list, key) => (Array.isArray(list) ? list : Object.entries(list ?? {})).map((o) => (Array.isArray(o) ? { v: o[0], label: String(o[1] ?? o[0]) } : typeof o === 'object' && o ? { v: o.value, label: String(o.label ?? o.value) } : { v: o, label: String(o) })).map((o) => ({ v: o.v, label: (key && t.option(key, String(o.v))) || o.label }));
  if (sel) {
    if (!KINDS[st]) return skip();
    if (st === 'qr_code') return { ...one, required: false, kind: 'qr', data: String(conf.data ?? '') };
    if (st === 'constant') return { ...one, required: false, kind: 'note', value: conf.value ?? null, label: String(conf.label ?? one.label) };
    if (st === 'select') return { ...one, kind: conf.multiple ? 'many' : 'choice', options: opts(conf.options, conf.translation_key), free: Boolean(conf.custom_value) };
    if (st === 'number') return { ...one, kind: 'number', min: conf.min ?? null, max: conf.max ?? null, step: conf.step ?? 1, unit: conf.unit_of_measurement ?? null };
    if (st === 'text') return conf.multiple ? skip() : { ...one, kind: conf.type === 'password' || SECRET.test(f.name) ? 'secret' : 'text', mode: conf.type ?? null, long: Boolean(conf.multiline) };
    if (st === 'country' || st === 'language') return { ...one, kind: 'choice', options: [], list: st, only: conf.countries ?? conf.languages ?? null, free: false };
    return { ...one, kind: KINDS[st] };
  }
  if (f.type === 'select') return { ...one, kind: 'choice', options: opts(f.options), free: false };
  if (f.type === 'multi_select') return { ...one, kind: 'many', options: opts(f.options), value: now ?? [] };
  if (f.type === 'boolean') return { ...one, kind: 'yes' };
  if (f.type === 'integer' || f.type === 'float') return { ...one, kind: 'number', min: f.valueMin ?? null, max: f.valueMax ?? null, step: f.type === 'integer' ? 1 : 'any', unit: null };
  if (f.type === 'string') return { ...one, kind: SECRET.test(f.name) ? 'secret' : 'text', mode: f.name.includes('mail') ? 'email' : null, long: false };
  if (f.type === 'constant') return { ...one, required: false, kind: 'note' };
  return skip();
}

/** the words of one integration, Hebrew first. `he` and `en` are Home Assistant's own resources */
export function wordsOf(handler, he = {}, en = {}) {
  const at = (path) => { const k = `component.${handler}.${path}`, h = he[k], e = en[k]; return { text: h ?? e ?? null, he: hebrew(h) }; };
  const own = (key, path) => { const x = at(path); return x.he && !PLAIN.has(key) ? x.text : WORDS[key] ?? x.text; };
  return {
    title: (step) => at(`config.step.${step}.title`), text: (step) => at(`config.step.${step}.description`),
    label: (step, key, group) => plain(own(key, group ? `config.step.${step}.sections.${group}.data.${key}` : `config.step.${step}.data.${key}`) ?? (group ? null : at(`config.step.${step}.sections.${key}.name`).text) ?? key.replace(/_/g, ' ')),
    hint: (step, key, group) => { const x = at(group ? `config.step.${step}.sections.${group}.data_description.${key}` : `config.step.${step}.data_description.${key}`); return ['host', 'ip_address', 'ip'].includes(key) ? ADDRESS : x.he ? plain(x.text) : null; },
    option: (key, v) => plain(at(`selector.${key}.options.${v}`).text ?? '') || null,
    error: (code) => { const x = at(`config.error.${code}`); return x.he ? plain(x.text) : ERRORS[code] ?? (plain(x.text ?? '') || ERRORS.unknown); },
    end: (code, fill) => { const x = at(`config.abort.${code}`); return x.he ? plain(x.text, fill) : ENDS[code] ?? (plain(x.text ?? '', fill) || 'החיבור נעצר'); },
    progress: (code) => { const x = at(`config.progress.${code}`); return { text: plain(x.text ?? '') || null, foreign: Boolean(x.text) && !x.he }; }, menu: (step, id) => plain(at(`config.step.${step}.menu_options.${id}`).text ?? id.replace(/_/g, ' ')), flow: at('config.flow_title').text,
  };
}

/** a step of Home Assistant, as the screen shows it
 *  form | menu | wait | done | end | beyond (with why: site, file or question) */
export function present(step, handler, t) {
  const fill = step.description_placeholders ?? {}, head = { flow: step.flow_id, handler };
  if (step.type === 'create_entry') return { ...head, type: 'done', title: step.title ?? null, entry: step.result?.entry_id ?? null };
  if (step.type === 'abort' && SITE.has(step.reason)) return { ...head, type: 'beyond', why: 'site' };
  if (step.type === 'abort') return { ...head, type: 'end', ok: FINE.has(step.reason), reason: step.reason, text: t.end(step.reason, fill) };
  if (step.type === 'progress' || step.type === 'progress_done' || step.type === 'external_done') return { ...head, type: 'wait', ...(step.progress_action ? t.progress(step.progress_action) : { text: null, foreign: false }) };
  if (step.type === 'external') return { ...head, type: 'beyond', why: 'site' };
  const title = t.title(step.step_id), text = t.text(step.step_id), say = { title: title.he ? plain(title.text, fill) : null, text: text.text ? plain(text.text, fill) || null : null, foreign: Boolean(text.text) && !text.he };
  if (step.type === 'menu') return { ...head, ...say, type: 'menu', options: (Array.isArray(step.menu_options) ? step.menu_options.map((id) => [id, null]) : Object.entries(step.menu_options ?? {})).map(([id, name]) => ({ id, label: name ? plain(name, fill) : t.menu(step.step_id, id) })) };
  if (step.type !== 'form') return { ...head, type: 'beyond', why: 'question' };
  const fields = (step.data_schema ?? []).map((f) => field(f, step.step_id, t)).filter(Boolean), flat = fields.flatMap((f) => (f.kind === 'group' ? f.fields : [f]));
  if (flat.some((f) => f.kind === 'beyond')) return { ...head, type: 'beyond', why: 'question' };
  // the country of the home is the likely answer, and not one to look for in a list of two hundred
  const errors = Object.fromEntries(Object.entries(step.errors ?? {}).map(([k, code]) => [k, t.error(String(code))]));
  return { ...head, ...say, type: 'form', step: step.step_id, fields, errors, last: step.last_step ?? null, address: flat.some((f) => f.required && ['host', 'ip_address', 'ip'].includes(f.key)) };
}

/** what was typed, in the shape the form asked for it: empty optional answers stay out */
export function answer(shown, typed = {}) {
  const out = {};
  const put = (into, f, v) => {
    if (f.kind === 'group') { const inner = {}; for (const x of f.fields) put(inner, x, v?.[x.key]); if (Object.keys(inner).length || f.required) into[f.key] = inner; return; }
    if (f.kind === 'qr') return; if (f.kind === 'note') { if (f.value !== null && f.value !== undefined) into[f.key] = f.value; return; }
    if (f.kind === 'yes') { into[f.key] = Boolean(v ?? f.value); return; }
    if (v === undefined || v === null || v === '') { if (f.required && f.kind !== 'number' && v === '') into[f.key] = ''; return; }
    into[f.key] = f.kind === 'number' ? Number(v) : f.kind === 'many' ? (Array.isArray(v) ? v : [v]) : f.kind === 'choice' ? f.options.find((o) => String(o.v) === String(v))?.v ?? v : String(v).slice(0, 4000);
  };
  for (const f of shown.fields ?? []) put(out, f, typed[f.key]);
  return out;
}

/** what Home Assistant found around the house by itself, and what asks to be let in again */
export function foundOf(flows, names, titles) {
  return flows.flatMap((f) => {
    const src = f.context?.source, again = src === 'reauth'; if (!again && !['zeroconf', 'ssdp', 'dhcp', 'usb', 'bluetooth', 'homekit', 'discovery', 'integration_discovery', 'mqtt', 'hardware'].includes(src)) return [];
    const maker = names.get(f.handler) ?? f.handler, fill = f.context?.title_placeholders ?? {}, flowTitle = titles?.get(f.handler), own = plain(flowTitle ? flowTitle : '{name}', fill) || fill.name || null;
    return [{ flow: f.flow_id, handler: f.handler, maker, name: own && own !== maker ? own : maker, again }];
  }).sort((a, b) => Number(b.again) - Number(a.again) || a.name.localeCompare(b.name));
}

/** every integration a device can come through, by the name on the box */
export function catalog(list) {
  const out = new Map(), walk = (o, brand) => { for (const [domain, x] of Object.entries(o ?? {})) { if (x.integrations) walk(x.integrations, x.name); else if (x.config_flow && !['helper', 'system', 'entity', 'virtual'].includes(x.integration_type)) out.set(domain, { handler: domain, name: x.name ?? brand ?? domain, brand: brand ?? null, kind: x.integration_type ?? null }); } };
  walk(list?.core?.integration); walk(list?.custom?.integration);
  return out;
}
/** What somebody typed, in Hebrew or in English. Nothing typed: the ones homes here have */
export function search(q, all) {
  const say = String(q ?? '').trim().toLowerCase().replace(/[׳״'"]/g, ''), known = BRANDS.filter((b) => all.has(b.handler));
  if (!say) return known.slice(0, POPULAR).map(({ handler, name }) => ({ handler, name }));
  const hit = (t) => String(t ?? '').toLowerCase().replace(/[׳״'"]/g, '').split(/[\s/(),.-]+/).some((w) => w.startsWith(say)) || String(t ?? '').toLowerCase().includes(say);
  const first = known.filter((b) => hit(b.name) || hit(b.say)).map(({ handler, name }) => ({ handler, name })), seen = new Set(first.map((x) => x.handler));
  const rest = [...all.values()].filter((x) => !seen.has(x.handler) && (hit(x.name) || hit(x.brand) || x.handler.startsWith(say))).sort((a, b) => Number(!a.name.toLowerCase().startsWith(say)) - Number(!b.name.toLowerCase().startsWith(say)) || a.name.localeCompare(b.name));
  return [...first, ...rest.map(({ handler, name }) => ({ handler, name }))].slice(0, 24);
}
