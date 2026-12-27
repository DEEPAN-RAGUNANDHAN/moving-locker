import test from 'node:test'; import assert from 'node:assert/strict';
import { codePhone, demoPhone } from '../web/core/phone.js';
import { newKey, signNote } from '../web/core/keys.js';
import { PLACES } from '../web/core/city.js';
import { H, booked, fakeSensor, locked, pay, run } from './help.mjs';
const ask = async (x, phone, act = 'open', change = {}) => { const o = { booking: x.b.id, act, locks: [[x.box.id, x.box.hello().nonce]] }; return x.box.ask({ ...o, proof: await phone.approve(o), ...change }); };
const home = async () => { const x = await locked(); await run(x.t, x.b.drop.due); return x; };

test('not paid: the locker has no owner, so even the right key does nothing', async () => {
  const x = await booked(); await run(x.t, x.b.load.due); x.box.at = [...PLACES.market.at]; const r = await ask(x, x.phone, 'load'); assert.equal(r.ok, false); assert.equal(r.checks.ticket, false); assert.equal(x.box.lid, false);
});
test('a stranger, the rider and the company are all refused, and 3 tries raise the alarm', async () => {
  const x = await home(), stranger = await demoPhone(), rider = await newKey(); assert.equal((await ask(x, stranger)).checks.key, false);
  assert.equal((await ask(x, { approve: async o => ({ kind: 'key', sig: await rider.sign(new TextEncoder().encode(JSON.stringify(['moving-locker/1', o.booking, o.act, o.locks]))) }) })).ok, false);
  assert.equal((await ask(x, { approve: async o => ({ kind: 'key', sig: await x.t.company.key.sign(new TextEncoder().encode(JSON.stringify(['moving-locker/1', o.booking, o.act, o.locks]))) }) })).ok, false);
  await x.t.settle(); assert.equal(x.box.bolted, true); assert.ok(x.box.siren > 0); assert.equal(x.t.company.alarms.at(-1).kind, 'guessing'); assert.ok((await ask(x, x.phone)).ok, 'a stranger must not be able to lock the owner out');
});
test('a recorded unlock cannot be played again', async () => {
  const x = await home(), o = { booking: x.b.id, act: 'open', locks: [[x.box.id, x.box.hello().nonce]] }, m = { ...o, proof: await x.phone.approve(o) };
  assert.ok((await x.box.ask(m)).ok); x.box.shut(); x.box.state = 'sealed'; assert.equal((await x.box.ask(m)).ok, false); x.box.hello(); const r = await x.box.ask(m); assert.equal(r.checks.fresh, false); assert.equal(x.box.lid, false);
});
test('two copies of one order sent together open it only once', async () => { const x = await home(), o = { booking: x.b.id, act: 'open', locks: [[x.box.id, x.box.hello().nonce]] }, m = { ...o, proof: await x.phone.approve(o) }; assert.equal((await Promise.all([x.box.ask(m), x.box.ask(m)])).filter(r => r.ok).length, 1); });
test('a slow answer, another locker and another step are refused', async () => {
  const x = await home(), other = x.t.boxesOf(x.b)[1]; let o = { booking: x.b.id, act: 'open', locks: [[x.box.id, x.box.hello().nonce]] }, proof = await x.phone.approve(o);
  x.t.time += 31; assert.equal((await x.box.ask({ ...o, proof })).checks.fresh, false); o = { ...o, locks: [[x.box.id, x.box.hello().nonce]] }; proof = await x.phone.approve(o); other.nonce = { ...x.box.nonce }; assert.equal((await other.ask({ ...o, proof })).checks.fresh, false); assert.equal((await other.ask({ ...o, locks: [[other.id, other.hello().nonce]], proof })).checks.key, false); assert.equal((await ask(x, x.phone, 'seal')).ok, false);
});
test('the owner cannot open it in the street or after the paid time', async () => {
  const x = await locked(); assert.equal((await ask(x, x.phone)).checks.place, false); x.box.at = [PLACES.lake.at[0] - 41, PLACES.lake.at[1]]; assert.equal((await ask(x, x.phone)).ok, false); x.t.time = x.b.until + 1; x.box.at = [...PLACES.lake.at]; const r = await ask(x, x.phone); assert.equal(r.checks.time, false); assert.equal(r.ok, false);
});
test('a home-made, edited or old ticket is refused', async () => {
  const x = await booked(); await pay(x.t, x.b); const good = x.b.tickets[0], thief = await newKey(), note = { ...JSON.parse(good.body), keys: [{ kind: 'key', pub: thief.pub }], n: 9 };
  assert.equal(await x.box.take(await signNote(thief, note)), false); assert.equal(await x.box.take({ body: JSON.stringify(note), sig: good.sig }), false); assert.equal(await x.box.take(x.b.tickets[1]), false); assert.equal(x.box.tickets.size, 0); assert.ok(await x.box.take(good)); assert.equal(await x.box.take(good), false);
});
test('a full locker cannot be given to somebody else, even by the company', async () => {
  const x = await locked(), s = await demoPhone(), t = await signNote(x.t.company.key, { ...JSON.parse(x.b.tickets[0].body), booking: 999, n: 1, keys: s.keys }), theirs = { ...x, b: { id: 999 } }; assert.ok(await x.box.take(t)); assert.equal(x.box.ticket.booking, x.b.id);
  assert.equal((await ask(theirs, s, 'load')).ok, false); await run(x.t, x.b.drop.due); for (const act of ['load', 'open']) assert.equal((await ask(theirs, s, act)).ok, false); assert.ok((await ask(x, x.phone)).ok);
});
test('the company cannot make itself the owner, or change where it opens', async () => {
  const x = await locked(), mine = JSON.parse(x.b.tickets[0].body), evil = [{ kind: 'key', pub: x.t.company.key.pub }], sign = c => signNote(x.t.company.key, { ...mine, n: 50, ...c });
  for (const c of [{ keys: evil }, { keys: [...mine.keys, ...evil] }, { home: PLACES.yard.at }, { shop: PLACES.yard.at }, { until: mine.until - 60 }]) assert.equal(await x.box.take(await sign(c)), false, JSON.stringify(c));
  assert.ok(await x.box.take(await sign({ until: mine.until + 1800 })), 'more time is fine'); await run(x.t, x.b.drop.due); assert.ok((await ask(x, x.phone)).ok);
});
test('the phone will not load a locker that answers to another key', async () => {
  const x = await booked(), spy = await demoPhone(); await pay(x.t, x.b); await x.box.take(await signNote(x.t.company.key, { ...JSON.parse(x.b.tickets[0].body), keys: [...x.phone.keys, ...spy.keys] })); await run(x.t, x.b.load.due); await assert.rejects(x.t.use(x.b, x.phone, 'load'), /another key/); assert.equal(x.box.lid, false);
});
test('a locker remembers the next bookings while it serves this one', async () => { const x = await booked({ town: { carts: 1 } }), again = x.t.company.book({ name: 'Arun', keys: x.phone.keys, boxes: x.b.boxes.map(({ type, size }) => ({ type, size })), shop: 'market', home: 'lake', load: 14 * H, drop: 15 * H }); again.boxes.forEach((b, i) => assert.equal(b.id, x.b.boxes[i].id)); for (const b of [x.b, again]) { await x.t.company.pay(b.id, { ref: 'm' + b.id, booking: b.id, amount: b.price }); await x.t.deliver(b); } for (const b of [x.b, again]) for (const [due, one, two] of [[b.load.due, 'load', 'seal'], [b.drop.due, 'open', 'done']]) { await run(x.t, due); for (const act of [one, two]) assert.ok((await x.t.use(b, x.phone, act)).every(r => r.ok), act); await x.t.settle(); } });
test('a real passkey answer opens it. One without a finger check, for another site or of another type does not', async () => {
  const phone = await fakeSensor(), x = await locked({ phone }); assert.equal(x.b.status, 'locked'); await run(x.t, x.b.drop.due); const other = await fakeSensor(), lazy = { approve: async o => { const p = await phone.approve(o), a = Uint8Array.from(atob(p.auth.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)); a[32] = 1; return { ...p, auth: btoa(String.fromCharCode(...a)) }; } };
  const older = await phone.approve({ booking: x.b.id, act: 'open', locks: [[x.box.id, 'yesterday']] }); assert.equal((await ask(x, { approve: async () => older })).ok, false, 'an old passkey answer'); x.box.wrong = [];
  assert.equal((await ask(x, other)).ok, false); assert.equal((await ask(x, lazy)).ok, false); assert.equal((await ask(x, { approve: o => phone.approve(o, 0, 'webauthn.create') })).ok, false); assert.ok((await ask(x, phone)).ok);
});
test('a passkey that never checked the finger is refused', async () => { const x = await booked({ phone: await fakeSensor('example.test', { checked: false }) }); await pay(x.t, x.b); await x.t.deliver(x.b); await run(x.t, x.b.load.due); assert.equal((await ask(x, x.phone, 'load')).checks.key, false); });
test('passcodes: easy ones refused, wrong ones rejected, five wrong ones make the phone wait', async () => {
  for (const c of ['12345', '111111', '123456', '987654', 'abcdef']) await assert.rejects(codePhone(c)); let now = 0; const phone = await codePhone('274915', () => now), o = { booking: 1, act: 'open', locks: [['A1', 'x']] };
  for (let i = 0; i < 5; i++) await assert.rejects(phone.approve(o, '274916'), /Wrong/); await assert.rejects(phone.approve(o, '274915'), /Wait/); now = 61; assert.ok((await phone.approve(o, '274915')).sig);
});
test('with no signal the owner can still open it, and the record arrives later', async () => { const x = await home(); x.t.boxesOf(x.b).forEach(b => b.jammed = true); assert.ok((await x.t.use(x.b, x.phone, 'open')).every(r => r.ok)); await x.t.settle(); assert.equal(x.b.status, 'locked'); x.t.boxesOf(x.b).forEach(b => b.jammed = false); await run(x.t, x.t.time + 15); assert.equal(x.b.status, 'opening'); assert.ok(!x.t.company.alarms.some(a => a.kind === 'record')); });
test('the lid cannot be locked while it is open', async () => { const x = await booked(); await pay(x.t, x.b); await x.t.deliver(x.b); await run(x.t, x.b.load.due); assert.ok((await ask(x, x.phone, 'load')).ok); assert.match((await ask(x, x.phone, 'seal')).why, /lid/); assert.equal(x.box.state, 'loading'); });
