# Moving Locker

Your shopping comes home in a locker on wheels that only you can open. Book lockers by size and material, meet the cart at the shop, lock them with your fingerprint, and choose when they come to your door.

**[Try it in your browser](https://deepan-ragunandhan.github.io/moving-locker/)** and press *Watch an example*. It takes about a minute.

![Someone tries to pry a locker open. The siren starts, and the owner and the control room are both warned](docs/alarm.jpg)

> **Status:** a working simulator and web app. The locks, signatures and checks are real code. There is no real cart or locker yet, payments are a demo, and the town and prices are made up.

## An example day

1. **Priya shops for the month.** Rice, oil, milk, vegetables and eggs. The app picks a steel, a cool, a fresh and a padded locker.
2. **She pays.** The company signs a ticket, and now the lockers answer only to her key.
3. **10:15, wholesale market.** The cart arrives. One finger scan opens all four. She loads them and locks them with another.
4. **She goes to work.** The cart carries other people's lockers too. Each person opens only their own.
5. **Someone tries to break in.** A stranger's finger is refused. Prying sets off the siren, and Priya and the control room are both warned.
6. **18:00, home.** The place, the time and her finger all match, so the lockers open.

## Try to break it

Book a locker, then press these while it is moving:

- **Someone else's finger**, or **the rider or control room**. No owner's key, no opening.
- **Replay a recorded unlock.** Every unlock number works once.
- **Pry it open** or **lift it off the cart.** Siren, and two warnings.
- **Block its signal.** You are both warned after a minute, and your own key still works.

You can use a real fingerprint or face through your device, a passcode, or the example finger.

## How the lock works

```mermaid
sequenceDiagram
  participant Phone
  participant Locker
  participant Company
  Phone->>Company: Book and pay
  Company->>Locker: Signed ticket: whose key, where, when
  Phone->>Locker: Hello
  Locker->>Phone: One-time number
  Phone->>Locker: That number, signed after your finger
  Locker->>Locker: Paid, place, time, number, key: all right?
  Locker->>Company: Record and alarms
```

The locker decides by itself, so it works with no signal. The company can follow it and send help, but has no key to open it.

**[Read the full design](docs/architecture.md)**: all parts, attacks, alarms, hardware and wiring, data, and what it does not solve.

## Results

From `npm run try`: 12 simulated days with three carts, then attacks on a full locker.

| | |
|---|---|
| Bookings finished | 160 of 160 |
| Stops on time | 100% |
| Driving for each booking | 1.17 km, against 1.40 km if every booking had its own cart |
| False alarms from potholes | 0 in 486 cart hours |
| Tricks tried on the lock | 3,000 |
| Tricks that opened it | 0 |
| Break-ins noticed from knocks alone | 88.3% of 600 |

The knocks and potholes are made-up signals, so real roads will give other numbers. Light hits are missed by the knock sensor, which is why the lid switch, the light sensor and the switch under the locker are there too. The carts also turned away 268 requests, because three carts were not enough for that many people.

## The code

| File | What it does |
|---|---|
| [`web/core/box.js`](web/core/box.js) | The locker: checks, sensors, siren, signed record |
| [`web/core/keys.js`](web/core/keys.js) | Signatures, tickets and passkey checks |
| [`web/core/phone.js`](web/core/phone.js) | Your key, behind a finger, face or passcode |
| [`web/core/company.js`](web/core/company.js) | Bookings, payments, tickets, alarms |
| [`web/core/goods.js`](web/core/goods.js) | Which locker for what, sizes and prices |
| [`web/core/town.js`](web/core/town.js), [`city.js`](web/core/city.js) | Carts, streets and time |
| [`web/scene.js`](web/scene.js), [`web/main.js`](web/main.js) | The 3D town and the app |

No build step and no packages to install:

```
cd web
npx serve
```

Run the 34 tests with `npm test` (Node 22 or newer).

## Licence

MIT. Made by [Deepan Ragunandhan](https://deepan-ragunandhan.deepan-portfolio.workers.dev). The 3D view uses [three.js](https://threejs.org) (MIT).
