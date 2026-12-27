import test from 'node:test'; import assert from 'node:assert/strict';
import { GOODS, SIZES, TYPES, fits, pack, priceOf, suits } from '../web/core/goods.js';
import { COLS, PLACES, ROWS, metres, route } from '../web/core/city.js';
import { H, SHOPPING, booked, locked, pay, run } from './help.mjs';

test('shopping is packed into lockers that suit it, and nothing is lost', () => {
  let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 300; i++) {
    const list = Object.fromEntries(GOODS.filter(() => r() < .4).map(g => [g.id, 1 + Math.floor(r() * 5)])), lots = pack(list), back = {};
    for (const l of lots) { assert.ok(fits(l.size, l.items) && suits(l.type, l.items) && TYPES[l.type].sizes.includes(l.size)); const apart = new Set(l.items.map(([id]) => GOODS.find(g => g.id === id).apart)); assert.equal(apart.size, 1, 'fish or soap shares a locker'); for (const [id, n] of l.items) back[id] = (back[id] || 0) + n; }
    assert.deepEqual(back, Object.fromEntries(Object.entries(list)));
  }
});
test('bigger, colder, further and longer all cost more', () => {
  const p = (type, size, m = 1000, h = 1) => priceOf([{ type, size }], m, h * H);
  assert.ok(p('steel', 'S') < p('steel', 'M') && p('steel', 'M') < p('steel', 'L') && p('steel', 'M') < p('cool', 'M') && p('steel', 'M', 2000) > p('steel', 'M') && p('steel', 'M', 1000, 3) > p('steel', 'M'));
  assert.equal(p('steel', 'M'), SIZES.M.base + 12);
});
test('routes stay on streets', () => {
  const P = Object.values(PLACES).map(p => p.at); for (const a of [...P, [100, 37], [-300, -250]]) for (const b of P) { const w = route(a, b); assert.deepEqual(w.at(-1), b); for (let i = 1; i < w.length; i++) { const [p, q] = [w[i - 1], w[i]]; assert.ok((p[0] === q[0] && COLS.includes(p[0])) || (p[1] === q[1] && ROWS.includes(p[1])), `${p} to ${q}`); } assert.ok(metres(a, b) >= Math.hypot(a[0] - b[0], a[1] - b[1]) - 1e-6); }
});
test('a locker is never promised to two people at once', async () => {
  const { t, phone, b } = await booked(); const seen = [b];
  for (let i = 0; i < 12; i++) try { seen.push(t.company.book({ name: 'x' + i, keys: phone.keys, ...SHOPPING, load: SHOPPING.load + i % 4 * 1200, drop: SHOPPING.drop + i % 4 * 1200 })); } catch (e) { assert.match(e.message, /No cart is free/); }
  assert.ok(seen.length >= 3 && seen.length < 13); const ids = seen.flatMap(b => b.boxes.map(x => x.id)); assert.equal(new Set(ids).size, ids.length);
});
test('wrong, partial or reused payments are refused', async () => {
  const { t, phone, b } = await booked();
  for (const r of [{ amount: b.price - 1 }, { amount: String(b.price) }, { booking: 999 }, { ref: '' }]) await assert.rejects(pay(t, b, r));
  assert.equal(b.status, 'not paid'); await pay(t, b); await assert.rejects(pay(t, b)); const c = t.company.book({ name: 'x', keys: phone.keys, ...SHOPPING, load: 13 * H, drop: 14 * H }); await assert.rejects(pay(t, c, { ref: 'p' + b.id, amount: c.price }), /already used/);
});
test('the whole trip: shop, lock, street, home, unlock', async () => {
  const x = await locked(); assert.equal(x.b.status, 'locked'); await run(x.t, x.b.drop.due); assert.deepEqual(x.t.cartOf(x.b).at, PLACES.lake.at);
  assert.ok((await x.t.use(x.b, x.phone, 'open')).every(r => r.ok)); assert.ok(x.t.boxesOf(x.b).every(b => b.lid)); assert.ok((await x.t.use(x.b, x.phone, 'done')).every(r => r.ok)); await x.t.settle();
  assert.equal(x.b.status, 'done'); assert.ok(x.t.boxesOf(x.b).every(b => b.state === 'idle' && !b.ticket)); assert.equal(x.t.company.alarms.length, 0);
});
test('nobody home: it comes back once, then waits at the yard until a new time is paid', async () => {
  const x = await locked(), due = x.b.drop.due; await run(x.t, due + 700); assert.equal(x.b.drop.due, due + 1800); assert.equal(x.box.state, 'sealed'); await run(x.t, due + 1800 + 700); assert.equal(x.b.status, 'held'); await run(x.t, x.b.until + 60);
  assert.equal((await x.t.use(x.b, x.phone, 'open'))[0].ok, false); const drop = Math.ceil(x.t.time / 900) * 900 + 1800, amount = x.t.company.laterPrice(x.b.id, drop);
  await assert.rejects(x.t.company.later(x.b.id, drop, { ref: 'l', booking: x.b.id, amount: 1 })); await x.t.company.later(x.b.id, drop, { ref: 'l', booking: x.b.id, amount }); await x.t.deliver(x.b); await run(x.t, drop); assert.ok((await x.t.use(x.b, x.phone, 'open')).every(r => r.ok));
});
test('tapping done twice is not an attack', async () => { const x = await locked(); await run(x.t, x.b.drop.due); for (const act of ['open', 'done', 'done', 'done', 'done']) await x.t.use(x.b, x.phone, act); for (let i = 0; i < 4; i++) { const o = { booking: x.b.id, act: 'done', locks: [[x.box.id, x.box.hello().nonce]] }; await x.box.ask({ ...o, proof: await x.phone.approve(o) }); } await x.t.settle(); assert.equal(x.b.status, 'done'); assert.equal(x.t.company.alarms.length, 0); });
test('nobody at the shop: cancelled, half returned, locker free again', async () => {
  const { t, b, box } = await booked(); await pay(t, b); await t.deliver(b); await run(t, b.load.due + 700); assert.equal(b.status, 'cancelled'); assert.equal(b.refund, Math.round(b.price / 2)); assert.equal(box.state, 'idle');
});
