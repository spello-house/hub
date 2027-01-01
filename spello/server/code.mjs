// The manager's code: a few digits that whoever runs the home knows, so that a child or a guest by the wall tablet does not
// change how the home is built by accident. It is not a lock against somebody who wants in: Home Assistant's own sign-in is
// that, and it stands in front of this. With no code set, whoever runs Home Assistant manages here, and nobody is asked.
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const OPEN = 10 * 60e3; // since the last thing that was done with it
const hash = (code, salt) => scryptSync(String(code), salt, 32).toString('hex');
export const proper = (code) => /^\d{4}$/.test(String(code ?? ''));

/** @param file {{salt: string, hash: string} | null} */
export function keeper(read, write, now = Date.now) {
  const keys = new Map(); let wrong = 0, shut = 0;
  return {
    async set() { return Boolean((await read('code', null))?.hash); },
    /** the right code gives a key that stays good while it is used */
    async enter(code, id) {
      const c = await read('code', null); if (!c?.hash) return { key: null, until: 0 };
      if (now() < shut) return { wait: Math.ceil((shut - now()) / 1000) };
      if (!proper(code) || !timingSafeEqual(Buffer.from(hash(code, c.salt)), Buffer.from(c.hash))) { wrong++; if (wrong % 5 === 0) { shut = now() + Math.min(15, 2 ** (wrong / 5 - 1)) * 60e3; return { wait: Math.ceil((shut - now()) / 1000) }; } return { wrong: true }; }
      wrong = 0; for (const [k, v] of keys) if (v.until < now()) keys.delete(k);
      const key = randomBytes(18).toString('base64url'), until = now() + OPEN; keys.set(key, { id, until }); return { key, until };
    },
    /** whether this key opens, for this person. What is only looking does not keep it open */
    opens(key, id, looking = false) { const k = keys.get(key); if (!k || k.id !== id || k.until < now()) return false; if (!looking) k.until = now() + OPEN; return true; },
    until: (key) => keys.get(key)?.until ?? 0,
    async change(code) { keys.clear(); wrong = 0; shut = 0; if (code === null) return write('code', null); const salt = randomBytes(16).toString('hex'); return write('code', { salt, hash: hash(code, salt) }); },
  };
}
