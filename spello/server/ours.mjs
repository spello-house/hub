// What we put in the box ourselves (operations/first-kits.md). These are ours to keep connected: they come already joined
// and named, and here is how one is joined again. Pure.
const HOLD = 'לוחצים לחיצה ארוכה, כ-5 שניות, על הכפתור שעל הרכיב, עד שהנורית מהבהבת.';
const WALL = 'הרכיב יושב מאחורי המפסק. אם הוא כבר בקיר, לא פותחים לבד: קודם מדברים איתנו.';
export const OURS = [
  { id: 'switch', name: 'מפסק חכם', kind: 'switch', models: ['ZBMINIL2', 'MINI-ZB2GS-L', 'MINI-ZB2GS', 'MINI-ZB1GS', 'MINI-ZB1GSP'], how: HOLD, care: WALL },
  { id: 'shade', name: 'תריס', kind: 'cover', models: ['MINI-ZBRBS'], how: HOLD, care: WALL },
  { id: 'boiler', name: 'דוד', kind: 'heater', models: ['BASIC-ZB1GSP'], how: HOLD, care: 'הרכיב יושב בלוח החשמל. לא פותחים לבד: קודם מדברים איתנו.' },
  { id: 'motion', name: 'חיישן תנועה', kind: 'sensor', models: ['SNZB-03P', 'SNZB-06P'], how: HOLD, care: null },
  { id: 'leak', name: 'חיישן נזילה', kind: 'sensor', models: ['SNZB-05P'], how: HOLD, care: null },
];
const flat = (m) => String(m ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const oursOf = (model) => OURS.find((o) => o.models.some((m) => flat(model) === flat(m))) ?? null;
/** the Zigbee radio of this box, by what Home Assistant says of it: its own (ZHA), or Zigbee2MQTT beside it */
export function radioOf(entries = [], devices = []) {
  if (entries.some((e) => e.domain === 'zha' && e.state === 'loaded')) return 'zha';
  if (devices.some((d) => /zigbee2mqtt/i.test(d.manufacturer ?? '') && /bridge/i.test(d.model ?? ''))) return 'z2m';
  return null;
}
