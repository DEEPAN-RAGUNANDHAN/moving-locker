// Signing and checking. Everything uses ECDSA on the P-256 curve: the same kind of key phones use for passkeys,
// and one a small security chip in the locker can check by itself.
const C = globalThis.crypto, EC = { name: 'ECDSA', namedCurve: 'P-256' }, SIGN = { name: 'ECDSA', hash: 'SHA-256' };
export const text = s => new TextEncoder().encode(s);
export const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const sha = async b => new Uint8Array(await C.subtle.digest('SHA-256', b));
export const random = n => C.getRandomValues(new Uint8Array(n));
const same = (a, b) => a.length === b.length && a.reduce((d, v, i) => d | (v ^ b[i]), 0) === 0;
const join = (...a) => { const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { out.set(x, i); i += x.length; } return out; };

export async function newKey() {
  const k = await C.subtle.generateKey(EC, false, ['sign', 'verify']);
  return { pub: b64(await C.subtle.exportKey('spki', k.publicKey)), sign: async bytes => b64(await C.subtle.sign(SIGN, k.privateKey, bytes)) };
}
const cache = new Map();
async function check(pub, sig, bytes) {
  try { if (!cache.has(pub)) cache.set(pub, C.subtle.importKey('spki', unb64(pub), EC, false, ['verify'])); return await C.subtle.verify(SIGN, await cache.get(pub), sig, bytes); } catch { return false; }
}
export const verify = (pub, sig, bytes) => { try { return check(pub, unb64(sig), bytes); } catch { return Promise.resolve(false); } };

// A signed note, such as the ticket the company gives a locker
export const signNote = async (key, note) => { const body = JSON.stringify(note); return { body, sig: await key.sign(text(body)) }; };
export const readNote = async (pub, signed) => (signed && await verify(pub, signed.sig, text(signed.body))) ? JSON.parse(signed.body) : null;

// What the phone signs: one step of one booking, with the one-time number of every locker it is meant for.
// So one finger scan can open all your lockers, and each still checks its own number.
export const order = o => text(JSON.stringify(['moving-locker/1', o.booking, o.act, o.locks]));

// Passkeys sign with a different number format, so turn it into the plain one
function plain(der) {
  let i = der[1] & 128 ? 2 + (der[1] & 127) : 2; const out = new Uint8Array(64);
  for (const at of [0, 32]) { if (der[i++] !== 2) throw new Error('Bad signature'); let n = der[i++], v = der.subarray(i, i + n); i += n; while (v.length > 32 && v[0] === 0) v = v.subarray(1); if (v.length > 32) throw new Error('Bad signature'); out.set(v, at + 32 - v.length); }
  return out;
}
// Did the owner approve this exact order? A passkey answer must also say that a finger, face or screen lock was checked.
export async function approved(key, bytes, proof) {
  if (!key || !proof || proof.kind !== key.kind) return false;
  if (key.kind === 'key') return verify(key.pub, proof.sig, bytes);
  try {
    const client = unb64(proof.client), auth = unb64(proof.auth), said = JSON.parse(new TextDecoder().decode(client));
    if (said.type !== 'webauthn.get' || said.challenge !== b64(await sha(bytes)) || !same(auth.subarray(0, 32), await sha(text(key.site))) || (auth[32] & 5) !== 5) return false;
    return await check(key.pub, plain(unb64(proof.sig)), join(auth, await sha(client)));
  } catch { return false; }
}
