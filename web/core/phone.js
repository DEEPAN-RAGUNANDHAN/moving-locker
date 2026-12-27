// The owner's phone. It keeps a private key and uses it only after a finger, face or passcode. The key never leaves the phone.
import { b64, newKey, order, random, sha, text } from './keys.js';
const C = globalThis.crypto;

// For the example: a key that a pretend finger unlocks
export async function demoPhone() { const k = await newKey(); return { how: 'demo', keys: [{ kind: 'key', pub: k.pub }], approve: async o => ({ kind: 'key', sig: await k.sign(order(o)) }) }; }

// A 6 digit passcode. The key is stored scrambled, and only the right passcode can put it back together.
export const PASSCODE = { wrong: 5, wait: 60 };
export async function codePhone(code, now = () => Date.now() / 1000) {
  if (!/^\d{6}$/.test(code)) throw new Error('Use 6 numbers');
  if (/^(\d)\1+$/.test(code) || '01234567890'.includes(code) || '09876543210'.includes(code)) throw new Error('That passcode is too easy to guess');
  const pair = await C.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']), salt = random(16), iv = random(12);
  const lock = async c => C.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 300000 }, await C.subtle.importKey('raw', text(c), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const kept = await C.subtle.encrypt({ name: 'AES-GCM', iv }, await lock(code), await C.subtle.exportKey('pkcs8', pair.privateKey)), pub = b64(await C.subtle.exportKey('spki', pair.publicKey));
  let wrong = 0, until = 0;
  return { how: 'code', keys: [{ kind: 'key', pub }], async approve(o, typed) {
    if (now() < until) throw new Error('Too many wrong passcodes. Wait a minute');
    let raw; try { raw = await C.subtle.decrypt({ name: 'AES-GCM', iv }, await lock(String(typed)), kept); } catch { if (++wrong >= PASSCODE.wrong) { wrong = 0; until = now() + PASSCODE.wait; } throw new Error('Wrong passcode'); }
    wrong = 0; const key = await C.subtle.importKey('pkcs8', raw, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    return { kind: 'key', sig: b64(await C.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, order(o))) };
  } };
}

// The phone's own fingerprint or face sensor, through a passkey. The website never sees the finger, only a signature.
export const hasSensor = async () => { try { return !!(await globalThis.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.()); } catch { return false; } };
export async function fingerPhone(name = 'Moving Locker demo') {
  const site = location.hostname, made = await navigator.credentials.create({ publicKey: { rp: { id: site, name: 'Moving Locker' }, user: { id: random(16), name, displayName: name }, challenge: random(32), pubKeyCredParams: [{ type: 'public-key', alg: -7 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' }, attestation: 'none', timeout: 60000 } });
  const pub = made?.response.getPublicKey?.(); if (!pub || made.response.getPublicKeyAlgorithm() !== -7) throw new Error('This device cannot make the right kind of key');
  return { how: 'finger', keys: [{ kind: 'passkey', pub: b64(pub), site }], async approve(o) {
    const r = (await navigator.credentials.get({ publicKey: { rpId: site, challenge: await sha(order(o)), allowCredentials: [{ type: 'public-key', id: made.rawId, transports: ['internal'] }], userVerification: 'required', timeout: 60000 } })).response;
    return { kind: 'passkey', client: b64(r.clientDataJSON), auth: b64(r.authenticatorData), sig: b64(r.signature) };
  } };
}
