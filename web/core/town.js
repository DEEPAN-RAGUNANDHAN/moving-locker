// Moves the carts, carries messages between phones, lockers and the company, and keeps time.
import { PLACES, dist, metres, route } from './city.js';
import { Box } from './box.js';
import { Company } from './company.js';
import { newKey } from './keys.js';
import { demoPhone } from './phone.js';

export const SPEED = 5.5, WAIT = 600, REST = 7200, SET = [['steel', 'L'], ['steel', 'M'], ['fresh', 'L'], ['fresh', 'M'], ['cool', 'M'], ['cool', 'S'], ['padded', 'M'], ['steel', 'S']];
const rng = s => () => { s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

export class Town {
  static async open({ carts = 3, seed = 1, time = 10 * 3600 } = {}) {
    const t = new Town(); Object.assign(t, { time, r: rng(seed), carts: [], boxes: new Map(), people: new Map(), busy: new Set() }); t.company = await Company.start(() => t.time);
    for (let i = 0; i < carts; i++) {
      const c = { id: 'ABC'[i], boxes: [], at: [PLACES.yard.at[0] + (i - 1) * 60, PLACES.yard.at[1]], home: null, path: [], stop: null, since: 0, metres: 0, dir: [1, 0], moving: false }; c.home = [...c.at];
      for (const [n, [type, size]] of SET.entries()) { const key = await newKey(), b = new Box({ id: c.id + (n + 1), type, size, company: t.company.key.pub, key, clock: () => t.time, send: m => t.company.hear(m) }); b.at = [...c.at]; b.cart = c; b.mounted = true; b.shake = 0; c.boxes.push(b.id); t.boxes.set(b.id, b); t.company.register(b, key.pub, c.id); }
      t.carts.push(c); t.company.carts.push({ id: c.id, boxes: c.boxes, get plan() { return c.plan; } });
    }
    return t;
  }
  boxesOf(b) { return b.boxes.map(x => this.boxes.get(x.id)); }
  cartOf(b) { return this.carts.find(c => c.id === b.cart); }
  async deliver(b) { for (const [i, box] of this.boxesOf(b).entries()) await box.take(b.tickets[i]); }          // over the mobile network, or carried by the owner's phone

  // The owner's phone talks to a locker nearby
  async use(b, phone, act, typed) {
    const did = (b.did ??= {})[act] ??= new Set(), boxes = this.boxesOf(b).filter(x => !did.has(x.id)), out = []; if (!boxes.length) return out;
    if (act === 'seal' || act === 'done') boxes.forEach(x => x.shut());
    const hi = boxes.map(x => x.hello(b.id)); if (hi.some(h => h.owner && JSON.stringify(h.owner) !== JSON.stringify(phone.keys))) throw new Error('This locker answers to another key. Do not use it');
    const o = { booking: b.id, act, locks: hi.map(h => [h.box, h.nonce]) }, proof = await phone.approve(o, typed); this.air = { ...o, proof };                    // anyone nearby could record this message
    for (const x of boxes) { const r = await x.ask({ ...o, proof }); if (r.ok) did.add(x.id); out.push(r); } return out;
  }

  // Other customers, who use the same locks and keys as you
  async extra({ name, boxes, shop, home, load, drop, late = 0 }) { const phone = await demoPhone(), b = this.company.book({ name, keys: phone.keys, boxes, shop, home, load, drop }); await this.company.pay(b.id, { ref: 'x' + b.id, booking: b.id, amount: b.price }); await this.deliver(b); this.people.set(b.id, { phone, late, ready: {} }); return b; }

  stops(c) { return this.company.bookings.filter(b => b.cart === c.id && ['paid', 'loading', 'locked', 'opening'].includes(b.status)).flatMap(b => [b.load, b.drop].filter(s => !s.done).slice(0, 1).map(s => ({ b, s }))).sort((x, y) => x.s.due - y.s.due); }
  step(dt) {
    this.time += dt;
    for (const c of this.carts) { this.drive(c, dt); for (const id of c.boxes) { const b = this.boxes.get(id); if (b.mounted) b.at = [c.at[0], c.at[1]]; if (b.type === 'cool') b.temp = 4 + Math.sin(this.time / 900 + c.boxes.indexOf(id)) * .6; b.sense({ shake: b.shake, mounted: b.mounted, light: b.lid && b.bolted ? 400 : 0 }, dt); b.shake = 0; } }
    this.company.watch();
  }
  drive(c, dt) {
    c.moving = false; if (c.held) return;
    if (c.stop) {
      const { b, s } = c.stop, over = s.done || !['paid', 'loading', 'locked', 'opening'].includes(b.status); if (over) { c.stop = null; return; }
      if (this.time - Math.max(c.since, s.due) > WAIT && ['paid', 'locked'].includes(b.status)) { this.company.missed(b, s); if (b.status === 'cancelled') this.boxesOf(b).forEach(x => x.drop(b.id)); c.stop = null; return; }
      this.serve(b, s); return;
    }
    const next = this.stops(c)[0], to = next && PLACES[next.s.place].at;
    if (next && dist(c.at, to) < 1) { c.path = []; if (next.s.due - this.time < 900) { c.stop = next; c.since = this.time; next.s.arrived ??= this.time; if (!next.s.told) { next.s.told = 1; this.company.tell(next.b, next.s.kind === 'load' ? `Your locker is at the ${PLACES[next.s.place].name.toLowerCase()}` : 'Your locker is outside your home'); } return; } }
    const leave = next && next.s.due - metres(c.at, to) / SPEED - 90, goal = next && this.time >= leave ? to : next && next.s.due - this.time < REST ? null : c.home;       // wait here for the next stop, or go home if it is a long time away
    if (!goal || dist(c.at, goal) < 1) { c.path = []; return; }
    if (!c.path.length || dist(c.path.at(-1), goal) > 1) { c.plan = route(c.at, goal); c.path = c.plan.slice(1); }
    let left = SPEED * dt; c.moving = true; c.metres += Math.min(left, metres(c.at, goal));
    while (left > 0 && c.path.length) { const p = c.path[0], d = dist(c.at, p); if (d > 0) c.dir = [(p[0] - c.at[0]) / d, (p[1] - c.at[1]) / d]; if (d <= left) { c.at = [...p]; c.path.shift(); left -= d; } else { c.at = [c.at[0] + c.dir[0] * left, c.at[1] + c.dir[1] * left]; left = 0; } }
    if (this.r() < dt * .02) for (const id of c.boxes) this.boxes.get(id).shake = 2.3 + this.r() * 1.5;                 // a pothole
  }
  // Customers other than you: they turn up, load or unload, and lock it again
  serve(b, s) {
    const p = this.people.get(b.id); if (!p || this.busy.has(b.id)) return; const first = s.kind === 'load' ? 'load' : 'open', second = s.kind === 'load' ? 'seal' : 'done', open = this.boxesOf(b).every(x => !x.bolted), at = p.ready[s.kind + s.tries] ??= Math.max(this.time, s.due + (s.kind === 'drop' && p.late > s.tries ? 1e6 : 0)) + 20;
    if (this.time < at || (open && this.time < p.ready[first] + 90)) return; this.busy.add(b.id); if (!open) p.ready[first] = this.time; this.use(b, p.phone, open ? second : first).finally(() => this.busy.delete(b.id));
  }
  async settle() { for (const b of this.boxes.values()) await b.chain; for (const r of this.company.boxes.values()) await r.line; }
}
