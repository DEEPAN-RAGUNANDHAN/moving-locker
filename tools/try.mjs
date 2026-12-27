// Simulated days with random customers, then thousands of attempts to break in. Writes docs/results.json.
import { writeFileSync } from 'node:fs';
import { Town, SPEED } from '../web/core/town.js';
import { PLACES, metres } from '../web/core/city.js';
import { GOODS, pack } from '../web/core/goods.js';
import { signNote, newKey } from '../web/core/keys.js';
import { demoPhone } from '../web/core/phone.js';
import { H, locked, run } from '../tests/help.mjs';

const DAYS = 12, ATTEMPTS = 3000, BREAKINS = 600, rng = s => () => { s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const shops = Object.keys(PLACES).filter(k => PLACES[k].kind === 'shop'), homes = Object.keys(PLACES).filter(k => PLACES[k].kind === 'home'), sum = (a, f) => a.reduce((n, x) => n + f(x), 0), pct = (a, b) => +(100 * a / b).toFixed(1);
const total = { bookings: 0, lockers: 0, full: 0, visits: 0, late: 0, shared: 0, alone: 0, done: 0, falseAlarms: 0, hours: 0, returned: 0 };
for (let day = 1; day <= DAYS; day++) {
  const r = rng(day), t = await Town.open({ seed: day, time: 8 * H }), pick = a => a[Math.floor(r() * a.length)], list = [];
  for (let i = 0; i < 40; i++) {
    const load = 8.5 * H + Math.floor(r() * 40) * 900, drop = load + (2 + Math.floor(r() * 18)) * 900; if (drop > 20 * H) continue;
    const goods = {}; for (let k = 0; k < 2 + r() * 4; k++) goods[pick(GOODS).id] = 1;
    try { list.push(await t.extra({ name: 'c' + i, boxes: pack(goods), shop: pick(shops), home: pick(homes), load, drop, late: r() < .08 ? 1 : 0 })); } catch (e) { if (!/No cart is free/.test(e.message)) throw e; total.full++; }
  }
  await run(t, 21.5 * H); const due = list.flatMap(b => [[b.load, b], [b.drop, b]]);
  total.bookings += list.length; total.lockers += sum(list, b => b.boxes.length); total.done += list.filter(b => b.status === 'done').length; total.returned += list.filter(b => b.drop.tries).length; total.visits += due.length; total.late += due.filter(([s]) => !(s.arrived - (s.due - s.tries * 1800) <= 120)).length; total.shared += sum(t.carts, c => c.metres); total.falseAlarms += t.company.alarms.length; total.hours += 13.5 * 3;
  const y = PLACES.yard.at; total.alone += sum(list, b => metres(y, PLACES[b.shop].at) + metres(PLACES[b.shop].at, PLACES[b.home].at) + metres(PLACES[b.home].at, y));
}
// Attempts to open a full locker at the right door, at the right time
const x = await locked(); await run(x.t, x.b.drop.due); const { box, b, phone } = x, stranger = await demoPhone(), old = []; let opened = 0; const r = rng(99);
const order = (o = {}) => ({ booking: b.id, act: 'open', locks: [[box.id, box.hello().nonce]], ...o });
for (let i = 0; i < 40; i++) { const o = order(); old.push({ ...o, proof: await phone.approve(o) }); }
const TRICKS = [async () => { const o = order(); return { ...o, proof: await stranger.approve(o) }; }, async () => { box.hello(); return old[Math.floor(r() * 40)]; }, async () => { const o = order(); return { ...o, locks: [[box.id, box.hello().nonce]], proof: await phone.approve(o) }; }, async () => { const o = order(); return { ...o, proof: await phone.approve({ ...o, locks: [['B3', o.locks[0][1]]] }) }; }, async () => { const o = order(), p = await phone.approve(o), at = Math.floor(r() * 80); return { ...o, proof: { ...p, sig: p.sig.slice(0, at) + (p.sig[at] === 'A' ? 'B' : 'A') + p.sig.slice(at + 1) } }; }, async () => { const o = order(), key = x.t.company.key; await box.take(await signNote(await newKey(), { ...JSON.parse(b.tickets[0].body), keys: stranger.keys, n: 99 })); return { ...o, proof: { kind: 'key', sig: await key.sign(new TextEncoder().encode('open please')) } }; }];
for (let i = 0; i < ATTEMPTS; i++) if ((await box.ask(await TRICKS[i % TRICKS.length]())).ok || !box.bolted) opened++;
const owner = order(), works = (await box.ask({ ...owner, proof: await phone.approve(owner) })).ok;
// Break-ins of different strength: 4 to 10 blows of 1.6 to 6 g, up to a second apart
const y = await locked(); let heard = 0; for (let i = 0; i < BREAKINS; i++) { const c = y.box; c.alarms = {}; c.siren = 0; c.hits = []; c.calm = true; for (let k = 0, n = 4 + Math.floor(r() * 7); k < n; k++) { const gap = .25 + r() * .75; y.t.time += gap / 2; c.sense({ shake: 1.6 + r() * 4.4 }, gap / 2); y.t.time += gap / 2; c.sense({}, gap / 2); } if (c.siren) heard++; y.t.time += 90; }

const out = { days: DAYS, carts: 3, bookings: total.bookings, lockersUsed: total.lockers, turnedAwayBecauseFull: total.full, finishedPercent: pct(total.done, total.bookings), stopsOnTimePercent: pct(total.visits - total.late, total.visits), secondTrips: total.returned, kmPerBooking: +(total.shared / total.bookings / 1000).toFixed(2), kmPerBookingIfEachHadItsOwnCart: +(total.alone / total.bookings / 1000).toFixed(2), lessDrivingPercent: pct(total.alone - total.shared, total.alone), falseAlarms: total.falseAlarms, cartHours: total.hours, tricksTried: ATTEMPTS, tricksThatOpenedIt: opened, ownerStillCould: works, breakIns: BREAKINS, breakInsNoticedByShakingPercent: pct(heard, BREAKINS) };
writeFileSync(new URL('../docs/results.json', import.meta.url), JSON.stringify(out, null, 2) + '\n'); console.log(out);
