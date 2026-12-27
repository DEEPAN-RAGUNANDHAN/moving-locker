import { Town } from '../web/core/town.js';
import { demoPhone } from '../web/core/phone.js';
import { b64, order, sha, text } from '../web/core/keys.js';
export const H = 3600, breathe = () => new Promise(r => setImmediate(r));
export async function run(t, to) { while (t.time < to) { t.step(1); while (t.busy.size) await breathe(); if (t.time % 60 < 1) await breathe(); } await t.settle(); }
export const SHOPPING = { boxes: [{ type: 'steel', size: 'M' }, { type: 'cool', size: 'S' }], shop: 'market', home: 'lake', load: 10.25 * H, drop: 11.5 * H };
export const pay = (t, b, more = {}) => t.company.pay(b.id, { ref: 'p' + b.id, booking: b.id, amount: b.price, ...more });
export async function booked(more = {}) { const t = await Town.open(more.town), phone = more.phone || await demoPhone(), b = t.company.book({ name: 'Priya', keys: phone.keys, ...SHOPPING, ...more.booking }); return { t, phone, b, box: t.boxesOf(b)[0] }; }
export async function locked(more) { const x = await booked(more); await pay(x.t, x.b); await x.t.deliver(x.b); await run(x.t, x.b.load.due); await x.t.use(x.b, x.phone, 'load', more?.code); await x.t.use(x.b, x.phone, 'seal', more?.code); await x.t.settle(); return x; }

// A pretend phone sensor that answers the way a real passkey does
export async function fakeSensor(site = 'example.test', { checked = true } = {}) {
  const C = crypto.subtle, k = await C.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const int = v => { let i = 0; while (i < 31 && !v[i]) i++; v = v.subarray(i); return v[0] & 128 ? [2, v.length + 1, 0, ...v] : [2, v.length, ...v]; };
  return { keys: [{ kind: 'passkey', pub: b64(await C.exportKey('spki', k.publicKey)), site }], async approve(o, _, type = 'webauthn.get') {
    const client = text(JSON.stringify({ type, challenge: b64(await sha(order(o))), origin: 'https://' + site })), auth = new Uint8Array([...await sha(text(site)), checked ? 5 : 1, 0, 0, 0, 1]);
    const raw = new Uint8Array(await C.sign({ name: 'ECDSA', hash: 'SHA-256' }, k.privateKey, new Uint8Array([...auth, ...await sha(client)]))), body = [...int(raw.subarray(0, 32)), ...int(raw.subarray(32))];
    return { kind: 'passkey', client: b64(client), auth: b64(auth), sig: b64(new Uint8Array([48, body.length, ...body])) };
  } };
}
