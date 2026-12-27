// The small computer inside each locker. It makes its own decisions, so it stays safe with no signal,
// and nobody can open it by asking nicely: not the rider, not the control room.
import { approved, b64, order, random, readNote, sha, text } from './keys.js';
import { dist } from './city.js';

export const RULES = {
  near: 40,            // metres from the agreed place, enough for normal GPS error
  nonce: 30,           // seconds a one-time number lives
  tries: 3,            // wrong keys within 5 minutes before the alarm
  hit: 2.2, hits: 4, within: 3,   // 4 knocks over 2.2 g within 3 seconds is a break-in, one or two is a pothole
  light: 20,           // lux inside a locker that should be dark
  siren: 120, again: 60,
  ping: 10,            // seconds between position messages
  cool: [8, 600],      // above 8 °C for 10 minutes
  battery: .15,
};
const WHY = { ticket: 'No paid booking for this locker', step: 'That is not the next step for this locker', time: 'The paid time is over', place: 'The locker is not at the agreed place', fresh: 'That one-time number is old or already used', key: 'This is not the owner' };
const STEPS = { load: ['idle', 'loading', 'shop'], seal: ['loading', 'sealed', 'shop'], open: ['sealed', 'emptying', 'home'], done: ['emptying', 'idle', 'home'] };

export class Box {
  constructor({ id, type, size, company, key, clock, send }) { Object.assign(this, { id, type, size, company, key, clock, send, state: 'idle', at: [0, 0], lid: false, battery: 1, temp: type === 'cool' ? 4 : 28, tickets: new Map(), ticket: null, nonce: null, siren: 0, log: [], wrong: [], hits: [], alarms: {}, waiting: [], jammed: false, last: -Infinity, n: 0, calm: true, warm: 0 }); this.chain = Promise.resolve('start'); }
  get bolted() { return this.state !== 'loading' && this.state !== 'emptying' && !this.released; }

  // The company's signed ticket says who the owner is, where, and until when. A copied or edited ticket fails the check.
  // Tickets for later bookings wait in a list. Only one owner has the locker at a time (this.ticket).
  async take(signed) {
    const t = await readNote(this.company, signed);
    if (!t || t.box !== this.id) return this.note('refused ticket', {}), false;
    const old = this.tickets.get(t.booking), fixed = x => JSON.stringify([x.keys, x.shop, x.home, x.from]);
    if (old && (t.n <= old.n || t.until < old.until || fixed(t) !== fixed(old))) return this.note('refused ticket', {}), false;       // more time is fine, a new owner or address is not
    this.tickets.set(t.booking, t); if (this.ticket?.booking === t.booking) this.ticket = t; this.note('ticket', { booking: t.booking }); return true;
  }
  drop(booking) { if (this.ticket?.booking === booking || !this.tickets.delete(booking)) return false; this.note('ticket removed', { booking }); return true; }

  // Step 1: the phone comes close and gets a one-time number.
  // It also says whose keys it obeys, so the phone can check before anything goes in.
  hello(booking) { this.nonce = { v: b64(random(16)), till: this.clock() + RULES.nonce }; return { box: this.id, nonce: this.nonce.v, owner: this.tickets.get(booking)?.keys }; }

  // Step 2: the phone sends back that number, signed after a fingerprint or passcode. Every check must pass.
  async ask({ act, booking, locks, proof }) {
    const t = this.ticket || this.tickets.get(booking), now = this.clock(), step = STEPS[act], n = this.nonce; this.nonce = null;      // a number works once, right or wrong
    const paid = !!t && t.booking === booking, nonce = locks.find(l => l[0] === this.id)?.[1], bytes = order({ booking, act, locks });
    const checks = { ticket: paid, step: !!step && step[0] === this.state, time: paid && now >= t.from && now <= t.until, place: paid && !!step && dist(this.at, t[step[2]]) <= RULES.near, fresh: !!n && n.v === nonce && now <= n.till, key: false };
    if (t) for (const k of t.keys) if (await approved(k, bytes, proof)) checks.key = true;
    const bad = ['key', 'fresh', 'ticket', 'step', 'place', 'time'].find(k => !checks[k]);
    if (!bad && step[0] !== this.state) return { ok: false, checks: { ...checks, step: false }, why: WHY.step };
    if (!bad && (act === 'seal' || act === 'done') && this.lid) return { ok: false, checks, why: 'Close the lid first' };
    if (bad) {
      this.note('refused', { act, why: bad }); if (!checks.key && this.state === 'sealed') { this.wrong = this.wrong.filter(x => now - x < 300); this.wrong.push(now); if (this.wrong.length >= RULES.tries) { this.wrong = []; this.alarm('guessing'); } }
      return { ok: false, checks, why: WHY[bad] };
    }
    this.state = step[1]; this.ticket = t; this.wrong = []; this.hits = []; if (act === 'open' || act === 'load') this.quiet(); if (act === 'load' || act === 'open') this.lid = true;
    this.note(act, { booking }); if (act === 'done') { this.tickets.delete(booking); this.ticket = null; } return { ok: true, checks };
  }

  // Large lockers have a glowing handle inside. It always opens the lid, because no lock is worth a trapped child.
  shut() { this.lid = false; this.released = false; }
  handle() { this.released = true; this.lid = true; this.alarm('handle'); }

  // Sensors: knocks, lid switch, light inside, and the switch that knows it is bolted to the cart
  sense({ shake = 0, lid = this.lid, light = 0, mounted = true }, dt) {
    const now = this.clock();
    if (this.bolted && this.state !== 'idle') {
      if (shake > RULES.hit && this.calm) { this.hits = this.hits.filter(t => now - t < RULES.within); this.hits.push(now); if (this.hits.length >= RULES.hits) this.alarm('forced'); }
      if (lid || light > RULES.light) this.alarm('opened');
    }
    this.calm = shake < RULES.hit * .6; if (!mounted) this.alarm('taken');
    if (this.type === 'cool' && this.state === 'sealed') { this.warm = this.temp > RULES.cool[0] ? this.warm + dt : 0; if (this.warm > RULES.cool[1]) this.alarm('warm'); }
    if (this.battery < RULES.battery) this.alarm('battery');
    if (this.siren && now > this.siren) this.siren = 0;
    if (now - this.last >= RULES.ping) { this.last = now; this.tell({ kind: 'ping', box: this.id, at: [...this.at], time: now, state: this.state, temp: this.temp, battery: this.battery }); }
  }
  alarm(kind) { const now = this.clock(); if (now - (this.alarms[kind] ?? -Infinity) < RULES.again) return; this.alarms[kind] = now; if (!['warm', 'battery'].includes(kind)) this.siren = now + RULES.siren; this.note('alarm', { alarm: kind, booking: this.ticket?.booking ?? null }); }
  quiet() { this.siren = 0; }

  // Every event is signed and tied to the one before it, so nobody can quietly remove a line.
  note(kind, data) {
    const e = { box: this.id, n: ++this.n, time: this.clock(), at: this.at.map(Math.round), kind, ...data }; this.log.push(e);
    this.chain = this.chain.then(async prev => { const body = JSON.stringify({ ...e, prev }), link = b64(await sha(text(body))); this.tell({ kind: 'event', body, sig: await this.key.sign(text(body)) }); return link; });
  }
  // No signal: keep the messages and send them in order later. Old positions are not worth keeping.
  tell(m) { if (this.jammed) { if (m.kind === 'event') this.waiting.push(m); return; } while (this.waiting.length) this.send(this.waiting.shift()); this.send(m); }
}
