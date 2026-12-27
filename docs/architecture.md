# How Moving Locker is designed

This is the full design. The parts marked **built** run in the simulator. The parts marked **design** are the plan for a real one.

## The idea in one line

The company can say *who paid*. Only your phone can say *open*. The locker checks both by itself.

## The parts

```mermaid
flowchart LR
  subgraph You
    P[Phone app<br/>keeps the private key]
  end
  subgraph Company
    S[Server<br/>bookings, tickets, tracking]
    C[Control room]
    M[Payment service]
  end
  subgraph Cart
    R[Rider]
    L[Lockers<br/>each with its own computer]
  end
  P -- book, pay, public key --> S
  M -- payment confirmed --> S
  S -- signed ticket --> L
  P <-- one-time number, signature<br/>over Bluetooth --> L
  L -- place, signed record, alarms --> S
  S -- alarms --> P
  S -- alarms --> C
  C -- sends help --> R
```

| Part | What it does | Status |
|---|---|---|
| Phone app | Booking, payment, tracking, and the key behind your finger or passcode | Built as a web app |
| Server | Bookings, prices, tickets, choosing carts, alarms | Built, runs inside the page |
| Locker computer | Checks every order, watches its sensors, keeps a signed record | Built as code, no hardware |
| Payment service | Takes the money and tells the server | Demo only |
| Carts and riders | Carry eight lockers each | Simulated |

## Opening a locker

```mermaid
sequenceDiagram
  participant You
  participant Phone
  participant Locker
  participant Server
  You->>Server: Book, with the phone's public key
  You->>Server: Pay the full price
  Server->>Locker: Ticket: owner's key, places, times (signed)
  Note over Phone,Locker: At the shop or at home
  Phone->>Locker: Hello
  Locker->>Phone: One-time number, and whose key I obey
  Phone->>You: Finger, face or passcode?
  You->>Phone: Yes
  Phone->>Locker: Step, booking and number, signed
  Locker->>Locker: Paid? Right place? Right time? New number? Owner's key?
  Locker->>You: Opens
  Locker->>Server: Signed record of what happened
```

The locker checks five things every time: a paid ticket, the agreed place (within 40 m), the paid time, a new one-time number (it lives 30 seconds and works once), and the owner's signature.

With several lockers in one booking, one finger scan approves all of them. Each locker still checks its own number.

### The steps of a locker

```mermaid
stateDiagram-v2
  [*] --> Empty
  Empty --> Loading: owner opens it at the shop
  Loading --> Locked: owner locks it
  Locked --> Emptying: owner opens it at home
  Emptying --> Empty: owner closes it, key forgotten
```

There is no other way from Locked to open, apart from the safety handle inside.

## Why the finger stays on your phone

A finger sensor on every locker sounds simpler, but it would store many people's fingerprints on boxes standing in the street. It would also fail with wet or dusty hands. Your phone already has a good sensor. The phone checks the finger, and the locker only sees a signature.

The app has three ways to unlock:

- **Your real finger or face**, through a [passkey](https://www.w3.org/TR/webauthn-2/). The locker checks the passkey's signature itself, including the mark that says a finger, face or screen lock was checked.
- **A 6 digit passcode**, which unscrambles the key kept on the phone. Five wrong tries make it wait a minute.
- **An example finger**, for people trying the demo.

## Which locker for what

| Locker | For | Sizes |
|---|---|---|
| Steel | Rice, oil, soap, heavy bags | Small, medium, large |
| Cool, 2 to 8 °C | Milk, fish, meat, medicine | Small, medium |
| Fresh, with air vents | Fruit and vegetables | Medium, large |
| Padded | Eggs, glass, phones | Small, medium |

Small is 60 litres and 15 kg, medium is 120 litres and 40 kg, large is 240 litres and 100 kg. Fish and meat never share with other food, and soap never shares with anything you eat.

Price = size × material + distance + time held. All prices are examples.

## Alarms

| What happens | How the locker knows | Who is told |
|---|---|---|
| Hitting or prying | 4 knocks over 2.2 g within 3 seconds. A pothole gives one or two | You and the control room, with a siren |
| Lid opens without the owner | Lid switch, or light inside | You and the control room, with a siren |
| Taken off the cart | Switch under the locker | You and the control room, with a siren |
| Wrong key three times | Counts refused keys | You and the control room, with a siren |
| Signal blocked | The server hears nothing for a minute | You and the control room |
| Cart leaves its route | The server compares place and plan | You and the control room |
| Cool locker over 8 °C for 10 minutes | Thermometer | You and the control room |

With no signal, the locker keeps its record and sends it later. The siren does not need a signal.

## Attacks and what stops them

| Attack | What stops it |
|---|---|
| Someone else's finger or phone | Their signature does not match the owner's key |
| Recording an unlock and playing it again | Each number works once |
| Using an unlock on another locker | The locker's own number must be in the signed message |
| Editing the ticket | The company's signature no longer matches |
| Paying less, or using one payment twice | The server compares amount and booking, and remembers payments |
| The rider or the control room opens it | They do not have the owner's key |
| A hacked company server names itself the owner | A locker refuses a new ticket that changes the owner or the places, and the phone checks the owner before loading |
| A stranger makes wrong tries to lock you out | Wrong tries raise the alarm but never block the owner |
| Deleting a line from the record | Each line is signed and tied to the one before |

### What this does not solve

- **You still trust the company to put honest software in the locker.** A real one needs signed updates, a locked chip and an outside check.
- **Force.** Strong tools open any box. The lock wins time and raises the alarm.
- **A passcode is weaker than a finger.** If someone takes the phone's storage, 6 digits can be guessed. A phone app should keep the key in its secure chip.
- **Lost phone.** The locker goes to the yard. It is opened by force in front of the customer, after an identity check, and that is recorded as an alarm. No hidden master key.

## The locker's hardware (design, not built)

| Part | Example | Connected to |
|---|---|---|
| Main chip | ESP32-S3, with Bluetooth | 3.3 V |
| Security chip | ATECC608B, holds the locker's key and checks signatures | I2C, pins 8 and 9 |
| Motion sensor | LIS3DH | I2C, pins 8 and 9, alert on pin 11 |
| Mobile signal and position | 4G modem with satellite positioning | Serial, pins 17 and 18 |
| Bolt | 12 V motor bolt with a DRV8871 driver | Pins 4 and 5 |
| Bolt position switch | Small switch | Pin 6 |
| Lid switch | Magnet switch | Pin 7 |
| Light inside | Light sensor | Pin 1 |
| Switch under the locker | Small switch | Pin 15 |
| Thermometer, cool lockers only | DS18B20 | Pin 21 |
| Handle inside, large lockers | Switch on the handle | Pin 10 |
| Siren | 12 V siren through a transistor | Pin 16 |
| Battery level | Two resistors | Pin 2 |

Power comes from the cart at 12 V, through a fuse, with a small backup battery inside the locker so cutting the cable does not silence it. The bolt stays shut when the power is gone.

**Safety:** a large locker can hold a child. It must have a glowing handle inside that always opens the lid, and air holes. The code has this rule, and the bolt must also open by hand from the inside without power.

## Data

| Record | Main fields |
|---|---|
| Booking | Number, name, public keys, lockers, shop, home, two times, price, status |
| Ticket (signed by the company) | Booking, locker, owner's public keys, two places, from, until, version |
| Record line (signed by the locker) | Locker, line number, time, place, what happened, link to the line before |
| Alarm | Locker, kind, booking, time, who closed it |

Fingerprints are never stored. Positions should be deleted after 30 days, and the record after the time allowed for complaints.

## What a real server would offer (design)

| Call | What it does |
|---|---|
| `POST /quotes` | Price for lockers, places and times |
| `POST /bookings` | Book, with the phone's public key |
| `POST /payments/confirmed` | Called by the payment service, never by the phone |
| `GET /bookings/{id}` | Status and place, for the owner only |
| `POST /bookings/{id}/later` | A later time, paid first |
| `POST /lockers/{id}/events` | Signed records from a locker |
| `GET /alarms` | For the control room |

## Choosing a cart

For each booking the server looks for a cart that has the right lockers free, and enough time between stops. If several do, it takes the one that has to drive the least extra. A cart waits where it is if its next stop is within two hours, or goes back to the yard to charge.

If nobody is home for 10 minutes, the cart leaves, still locked, and comes back once after 30 minutes for free. After that the locker waits at the yard until the owner pays for a new time.

## From simulator to street

1. Build one steel locker with the parts above and test the lock, the siren and the inside handle.
2. Move the server out of the page and connect a real payment service.
3. Make phone apps. A web page on an iPhone cannot use Bluetooth, so the web app alone is not enough.
4. Record real rides on bad roads and set the alarm limits from them.
5. Have an outside team try to break in.
6. Start with one cart, one market and a few streets. Check the local rules for goods vehicles, food and payments first.
