// The company's server: bookings, payments, tickets, tracking and alarms.
// It can say who paid. It has no key that opens a locker.
import { PLACES, metres, offRoute } from './city.js';
import { SIZES, TYPES, laterPrice, priceOf, suits, fits } from './goods.js';
import { b64, newKey, sha, signNote, text, verify } from './keys.js';

export const GAP = 600, HOLD = 3600, SILENT = 60, OPEN = [8 * 3600, 21 * 3600];
export const ALARM = {
  forced: ['Someone is hitting or prying the locker', 'urgent'], opened: ['The lid opened without the owner', 'urgent'], taken: ['The locker was taken off its cart', 'urgent'],
  guessing: ['Someone else tried to unlock it 3 times', 'urgent'], handle: ['The safety handle inside was pulled', 'urgent'], silent: ['No signal from the locker', 'check'],
  route: ['The cart left its planned route', 'check'], warm: ['The cool locker is getting warm', 'check'], battery: ['The tracker battery is low', 'check'], record: ['The locker\'s record does not add up', 'urgent'],
};

export class Company {
  static async start(clock) { const c = new Company(); c.clock = clock; c.key = await newKey(); return c; }
  constructor() { Object.assign(this, { bookings: [], carts: [], boxes: new Map(), used: new Set(), alarms: [], notices: [], next: 101 }); }
  register(box, pub, cart) { this.boxes.set(box.id, { box: box.id, type: box.type, size: box.size, pub, cart, at: null, seen: null, state: 'idle', temp: null, tail: 'start', n: 0, silent: false }); }
  get(id) { const b = this.bookings.find(b => b.id === id); if (!b) throw new Error('No such booking'); return b; }
  live(b) { return !['cancelled', 'done'].includes(b.status); }

  // One cart takes the whole booking. It needs free lockers of the right kind and enough time between stops.
  // If several carts can, the one that drives the fewest extra metres gets it.
  find({ boxes, load, drop, shop, home }) {
    const busy = this.bookings.filter(b => this.live(b)); let best = null;
    for (const cart of this.carts) {
      const taken = new Set(busy.filter(b => b.cart === cart.id && b.load.due - 900 < drop + HOLD && b.drop.due + HOLD > load - 900).flatMap(b => b.boxes.map(x => x.id))), got = [];
      for (const want of [...boxes].sort((a, b) => SIZES[b.size].litres - SIZES[a.size].litres)) { const id = cart.boxes.map(i => this.boxes.get(i)).filter(b => b.type === want.type && SIZES[b.size].litres >= SIZES[want.size].litres && !taken.has(b.box) && !got.some(g => g.id === b.box)).sort((a, b) => SIZES[a.size].litres - SIZES[b.size].litres)[0]; if (!id) break; got.push({ ...want, id: id.box }); }
      if (got.length < boxes.length) continue;
      const stops = busy.filter(b => b.cart === cart.id).flatMap(b => [b.load, b.drop]).filter(s => !s.done), clash = [[load, shop], [drop, home]].some(([t, p]) => stops.some(s => Math.abs(s.due - t) < (s.place === p ? 1 : GAP + metres(PLACES[s.place].at, PLACES[p].at) / 5.5 - 1)));
      if (clash) continue;
      const tour = list => ['yard', ...list.sort((a, b) => a.due - b.due).map(s => s.place), 'yard'].reduce((n, p, i, a) => i ? n + metres(PLACES[a[i - 1]].at, PLACES[p].at) : 0, 0), extra = tour([...stops, { due: load, place: shop }, { due: drop, place: home }]) - tour([...stops]);
      if (!best || extra < best.extra) best = { cart, got, extra };
    }
    return best;
  }
  quote({ boxes, shop, home, load, drop }) { return priceOf(boxes, metres(PLACES[shop].at, PLACES[home].at), drop - load); }

  book({ name, keys, boxes, shop, home, load, drop }) {
    if (!boxes?.length) throw new Error('Choose at least one locker');
    if (!keys?.length) throw new Error('Set up your key first');
    if (PLACES[shop]?.kind !== 'shop' || PLACES[home]?.kind !== 'home') throw new Error('Choose a shop and a home');
    if (load < this.clock() + 300 || load < OPEN[0] || drop > OPEN[1]) throw new Error('Choose a time between 8 in the morning and 9 at night');
    if (drop - load < 900) throw new Error('Leave at least 15 minutes for the trip');
    for (const b of boxes) { if (!TYPES[b.type]?.sizes.includes(b.size)) throw new Error('We do not have that locker'); if (b.items && !suits(b.type, b.items)) throw new Error(`${TYPES[b.type].name} does not suit everything in it`); if (b.items && !fits(b.size, b.items)) throw new Error('That size is too small'); }
    const f = this.find({ boxes, load, drop, shop, home }); if (!f) throw new Error('No cart is free with those lockers at that time. Try another time');
    const b = { id: this.next++, name, keys, boxes: f.got, cart: f.cart.id, shop, home, price: this.quote({ boxes, shop, home, load, drop }), status: 'not paid', load: { kind: 'load', place: shop, due: load, tries: 0 }, drop: { kind: 'drop', place: home, due: drop, tries: 0 }, until: drop + HOLD, n: 0, made: this.clock() };
    this.bookings.push(b); return b;
  }
  receipt(r, id, amount) { if (!r?.ref || r.booking !== id || r.amount !== amount) throw new Error('The payment does not match this booking'); if (this.used.has(r.ref)) throw new Error('This payment was already used'); this.used.add(r.ref); }

  // Payment makes the ticket. Without a ticket a locker has no owner, so it cannot be opened at all.
  async pay(id, receipt) { const b = this.get(id); if (b.status !== 'not paid') throw new Error('This booking is already paid or cancelled'); this.receipt(receipt, id, b.price); b.status = 'paid'; b.paid = b.price; return this.tickets(b); }
  async tickets(b) { b.n++; const p = k => PLACES[b[k]].at; return b.tickets = await Promise.all(b.boxes.map(x => signNote(this.key, { v: 1, n: b.n, booking: b.id, box: x.id, keys: b.keys, shop: p('shop'), home: p('home'), from: b.load.due - 900, until: b.until }))); }
  cancel(id) { const b = this.get(id); if (!['not paid', 'paid'].includes(b.status)) throw new Error('Your shopping is already in the locker'); b.status = 'cancelled'; b.refund = b.paid || 0; return b; }
  laterPrice(id, drop) { return laterPrice(drop - this.get(id).drop.due); }
  async later(id, drop, receipt) {
    const b = this.get(id); if (!['paid', 'locked', 'held'].includes(b.status)) throw new Error('It is too late to change the time'); if (drop <= b.drop.due || drop > OPEN[1]) throw new Error('Choose a later time, before 9 at night');
    this.receipt(receipt, id, this.laterPrice(id, drop)); b.paid += receipt.amount; b.drop.due = drop; b.drop.tries = 0; b.until = drop + HOLD; if (b.status === 'held') b.status = 'locked'; return this.tickets(b);
  }
  // Nobody came. The locker stays shut and goes round again, once for free.
  missed(b, stop) {
    stop.tries++;
    if (stop.kind === 'load') { b.status = 'cancelled'; b.refund = Math.round(b.paid / 2); this.tell(b, 'Nobody came to the shop, so we cancelled and returned half'); return; }
    if (stop.tries < 2) { stop.due += 1800; this.tell(b, 'Nobody was home. Your locker is still shut and comes back in 30 minutes'); }
    else { b.status = 'held'; this.tell(b, 'Your locker is safe at our yard. Choose a new time to get it back'); }
  }
  tell(b, words, urgent = false) { this.notices.push({ booking: b.id, name: b.name, time: this.clock(), words, urgent }); }

  // ---------- messages from the lockers
  async hear(m) {
    if (m.kind === 'ping') { const r = this.boxes.get(m.box); if (!r) return; Object.assign(r, { at: m.at, seen: m.time, state: m.state, temp: m.temp, battery: m.battery }); if (r.silent) { r.silent = false; for (const a of this.alarms) if (a.box === m.box && a.kind === 'silent' && !a.closed) a.closed = 'The signal came back'; } return; }
    let e; try { e = JSON.parse(m.body); } catch { return; } const r = this.boxes.get(e.box); if (!r) return;
    r.line = (r.line || Promise.resolve()).then(async () => {
      if (!await verify(r.pub, m.sig, text(m.body))) return this.raise(e.box, 'record', null);
      if (e.prev !== r.tail || e.n !== r.n + 1) this.raise(e.box, 'record', null); r.tail = b64(await sha(text(m.body))); r.n = e.n;
      const b = this.bookings.find(b => b.id === e.booking), all = act => b.boxes.every(x => x[act] || x.id === e.box);
      if (e.kind === 'alarm') this.raise(e.box, e.alarm, b, e.time);
      else if (b && ['load', 'seal', 'open', 'done'].includes(e.kind)) {
        const every = all(e.kind); b.boxes.find(x => x.id === e.box)[e.kind] = e.time;
        if (e.kind === 'load') b.status = 'loading'; if (e.kind === 'seal' && every) { b.status = 'locked'; b.load.done = true; } if (e.kind === 'open') { b.status = 'opening'; b.reached ??= e.time; } if (e.kind === 'done' && every) { b.status = 'done'; b.drop.done = true; }
      }
    }); return r.line;
  }
  raise(box, kind, b, time = this.clock()) {
    b ??= this.bookings.find(b => ['paid', 'loading', 'locked', 'held', 'opening'].includes(b.status) && b.boxes.some(x => x.id === box)) || null;
    const a = { id: this.alarms.length + 1, box, kind, words: ALARM[kind][0], level: ALARM[kind][1], booking: b?.id ?? null, time, heard: this.clock(), closed: null }; this.alarms.push(a); if (b) this.tell(b, `${ALARM[kind][0]}. ${b.boxes.length > 1 ? `Locker ${box}. ` : ''}Our team has been told too`, a.level === 'urgent'); this.onalarm?.(a); return a;
  }
  close(id, words = 'Staff checked it') { const a = this.alarms.find(a => a.id === id); if (a) a.closed ??= words; return a; }

  // Things only the company can notice: a locker that went quiet, or a cart in the wrong place
  watch() {
    const now = this.clock();
    for (const r of this.boxes.values()) if (r.seen !== null && !r.silent && now - r.seen > SILENT) { r.silent = true; this.raise(r.box, 'silent', null); }
    for (const c of this.carts) for (const id of c.boxes) { const r = this.boxes.get(id), off = r.state === 'sealed' && !!c.plan && offRoute(r.at, c.plan) > 150; if (off && !r.off) this.raise(id, 'route', null); r.off = off; }
  }
}
