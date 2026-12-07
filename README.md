# Mnada

*Mnada* is Swahili for auction. It's a furniture auction marketplace for students in Nairobi. Students list a desk, bed or fridge they are moving out with, others bid for 48 hours, and the highest bidder wins.

## Run it locally

```bash
npm install && npm --prefix web install
cp .env.example .env        # then fill in JWT_SECRET (instructions inside)
npm run seed                # demo data. Wipes the whole development database
npm run dev                 # terminal 1: API on http://localhost:5050
npm run dev:web             # terminal 2: open http://localhost:5173
npm test                    # 57 automated tests, each with its own throwaway database
```

For production, `npm run build` builds the app into `web/dist`, and `npm start` serves both
the app and the API from one port.

> Why port 5050 and not 5000? On Macs, port 5000 is taken by AirPlay Receiver.

Demo logins after seeding (password `password123`):

| Who | Phone | Good for trying |
|---|---|---|
| Mary Wanjiku | 0700 111 222 | won an item (confirm you'll collect), active bids, a chat |
| Felix Robinson | 0712 345 678 | seller with live listings and an unread message |
| Brian Otieno | 0711 223 344 | rival bidder |
| Achieng Atieno | 0722 334 455 | seller |
| Kevin Mutua | 0733 445 566 | seller and bidder |

In development nothing real is sent: SMS codes are printed in the server terminal, and
M-Pesa payments (only used when `COMMITMENT_MODE=fee`) are simulated: the "buyer" approves 4 seconds after the prompt.

## How the code is organised

```
server/
  server.js              Entry point: connect DB → start auction closer → listen
  app.js                 Builds the app: security headers, routes, error handling
  config/
    env.js               Reads .env and refuses to start if something is missing or weak
    db.js                MongoDB connection
  models/                What's stored in the database
    User.js              name, phone, hashed password, favourites
    Item.js              listing + auction state (price, bidCount, status, winner)
    Bid.js               every bid ever placed
  routes/                The API: URLs the frontend calls
    auth.js              register, login, logout, profile, change password
    items.js             browse, view, create, edit, delete listings
    bids.js              place a bid, bid history
    favorites.js         save / unsave items
    uploads.js           photo uploads
    users.js             public seller profiles
    myBids.js            items I've bid on and whether I'm winning
    messages.js          buyer ↔ seller chat
    notifications.js     in-app alerts
    payments.js          M-Pesa commitment fees + Safaricom callback (fee mode)
  middleware/            Code that runs before routes
    auth.js              session cookies: who is this request from?
    validate.js          rejects badly-shaped input before it reaches a route
    security.js          rate limits + cross-site request guard
    errors.js            turns any error into a safe JSON reply
  services/
    images.js            photo checks, metadata stripping, storage
    auctionCloser.js     ends auctions on time, records winners, starts the 24h commit clock
    handover.js          after the auction: commit, strikes, second-chance offers
    otp.js               SMS verification codes
    sms.js               Africa's Talking SMS (or terminal output in dev)
    mpesa.js             Safaricom Daraja STK Push (or simulation in dev)
    realtime.js          live updates over WebSockets (socket.io)
    notify.js            save + push a notification
  utils/                 small helpers (what is public about a user, etc.)
  seed.js                demo data for development
  backup.js              copy a database to ~/Mnada-backups
  seed-assets/           demo listing photos (Unsplash license)
tests/                   automated checks for every rule above

web/                     the frontend (React + TypeScript, built with Vite)
  src/
    main.tsx             app start-up: data cache, router, fonts, styles
    App.tsx              page routes + app-wide live alerts
    lib/                 the plumbing
      api.ts             every call to the backend goes through here
      auth.ts            who's signed in, sign-out, saved items
      socket.ts          the live connection and its hooks
      types.ts           shapes of the data the API returns
      format.ts          KES, countdowns, lot numbers, category colours
    components/          reusable pieces: item card, countdown, price roll,
                         photo uploader, SMS code boxes, header, notifications…
    pages/               Home, Item, Sell, Sign in/up, Me, Messages, Seller
    styles/
      tokens.css         every colour, size and curve (light + dark themes)
      base.css           reset, type, and the drifting background
      ui.css             buttons, fields, cards, chips, toasts
      pages.css          page layouts
```

## Design: "Jacaranda Night"

Named after the jacaranda trees that turn Nairobi purple every October. The app sits on a
deep night canvas (or warm paper in light mode), with slow-drifting colour fields and a film-grain texture over them.
Each furniture category has its own two-colour aura that tints its cards and item pages.
Electric lime is reserved for anything live: the live indicator, winning bids, "you're leading".

Type pairs Bricolage Grotesque (bold, characterful) with Instrument Serif italics for the
emotional words. Fonts are bundled with the app, so no third-party font requests are made.
The interface is mobile-first, with a thumb-reachable tab bar on phones. It respects the device's light/dark
setting, and turns animation off for people who ask their device to reduce motion.

## API

| Method | URL | Who | What |
|---|---|---|---|
| POST | `/api/auth/send-code` | anyone | text a 6-digit code (`purpose`: register / reset) |
| POST | `/api/auth/register` | anyone | create account with the texted code, signs you in |
| POST | `/api/auth/reset-password` | anyone | forgot password: new password + texted code |
| POST | `/api/auth/login` | anyone | sign in |
| POST | `/api/auth/logout` | anyone | sign out on this device |
| POST | `/api/auth/logout-all` | signed in | sign out on every device |
| GET / PATCH | `/api/auth/me` | signed in | your profile |
| POST | `/api/auth/change-password` | signed in | also signs out other devices |
| GET | `/api/items` | anyone | live auctions: `search`, `category`, `condition`, `sort`, `page` |
| GET | `/api/items/:id` | anyone | one item (seller phone shown only when signed in) |
| GET | `/api/items/mine` | signed in | your listings |
| GET | `/api/items/won` | signed in | auctions you won + seller contact |
| POST | `/api/uploads` | signed in | upload photos (multipart `photos`), returns URLs |
| POST | `/api/items` | signed in | create a listing |
| PATCH / DELETE | `/api/items/:id` | owner | edit / delete (limited once bids exist) |
| GET / POST | `/api/items/:id/bids` | anyone / signed in | bid history / place bid |
| GET | `/api/favorites` | signed in | saved items |
| PUT / DELETE | `/api/favorites/:id` | signed in | save / unsave |
| GET | `/api/users/:id` | anyone | public seller profile |
| GET | `/api/bids/mine` | signed in | items I've bid on, my best bid, winning or not |
| GET / POST | `/api/conversations` | signed in | inbox / message a seller about an item |
| GET / POST | `/api/conversations/:id/messages` | participants | read / send in a thread |
| POST | `/api/conversations/:id/read` | participants | mark thread read |
| GET | `/api/notifications` | signed in | latest alerts + unread count |
| POST | `/api/notifications/read-all` | signed in | mark all read |
| POST | `/api/items/:id/commit` | winner | "I'll collect it" (confirm mode) |
| POST | `/api/items/:id/decline` | winner | back out (a strike, unless it was a second-chance offer) |
| POST | `/api/items/:id/collected` | seller | buyer picked it up, deal done |
| POST | `/api/items/:id/no-show` | seller | confirmed buyer never came (strike + runner-up) |
| GET | `/api/config` | anyone | which commitment mode is on |
| GET | `/api/auth/session` | anyone | who is signed in (`user: null` if nobody) |
| POST | `/api/payments/commitment` | winner | pay the commitment fee by M-Pesa (fee mode) |
| GET | `/api/payments/:id` | owner | payment status |
| POST | `/api/payments/mpesa/callback/:secret` | Safaricom | payment result |
| GET | `/api/health` | anyone | is the server and database up |

**Live events** (socket.io, same origin). The client sends `watch` / `unwatch` with an item id.
The server pushes `bid` and `closed` to an item's watchers, and `notification`, `message`
and `payment` to the signed-in user's own devices.

## Auction rules

- Auctions last 48 hours.
- The first bid must be at least the starting price. After that, each bid must beat the current price by **KES 50 or 5%, whichever is more**.
- You can't bid on your own item or outbid yourself.
- **Anti-sniping:** a bid in the last 2 minutes pushes the end time to 2 minutes from that bid.
- Once someone has bid, the seller can only edit the description, location and trade-in flag, and can't delete the listing.
- When time runs out the item becomes **sold** (the highest bidder wins and can see the seller's phone) or **expired** (no bids).
- The winner has **24 hours to confirm** they'll collect it. Confirming unlocks the seller's number for arranging pickup.
  The buyer pays the seller in person on collection, after checking the item. Mnada never holds anyone's money.
- **Strikes:** not confirming in time, backing out, or a seller-reported no-show = 1 strike. **2 strikes in 6 months pause bidding.**
- **Second chance:** when a winner falls through, the next highest bidder is offered the item at their own best bid.
  Declining a second-chance offer is never penalised. If nobody is left, the item ends unsold.
- **Fee mode** (`COMMITMENT_MODE=fee`, for later): confirming means paying Mnada a small non-refundable
  commitment fee by M-Pesa (KES 50 under KES 5,000, otherwise KES 100). Needs a registered business with a Till/Paybill.

## Security, in plain terms

| Threat | Defence |
|---|---|
| Someone steals your login | Sessions live in an `httpOnly` cookie that page scripts can't read. They expire after 7 days and can be revoked on every device. |
| Password database leaks | Passwords are bcrypt-hashed (cost 12), so they can't be reversed. |
| Password guessing | 10 login attempts per 15 minutes per phone number, plus 100 per network, so students sharing campus Wi-Fi aren't locked out together. |
| Probing which phone numbers have accounts | Unknown number and wrong password give the same error and take the same time. |
| Evil website makes your browser bid | `SameSite` cookies plus an Origin check on every change. |
| Injected scripts (XSS) | Content-Security-Policy header, and React escapes all user text when it renders it. |
| NoSQL injection, junk input | Every request body and query is validated by a strict schema. |
| Two bids at the same instant both "win" | Atomic check-and-update in MongoDB, covered by tests. |
| Seller edits price or expiry after bidding | Whitelisted editable fields, locked once bids exist. |
| Phone numbers scraped | Never public. Shown only to signed-in users on an item page, and to auction winners. |
| Malicious "image" uploads or GPS leaks in photos | Every photo is decoded and re-encoded. Metadata is stripped and the size is capped. |
| Fake accounts with other people's numbers | Sign-up requires a 6-digit SMS code. Codes are hashed, single-use, expire after 10 minutes, die after 5 wrong guesses, and are limited to 1 per minute and 5 per hour per number. |
| Forged "payment succeeded" messages | Secret callback URL, only payments we started, exact amount match, and a direct confirmation query to Safaricom before marking anything paid. Replays are ignored. |
| Reading other people's chats or payments | Every lookup is scoped to its participants. Others get a 404 that looks like "doesn't exist". |
| Vulnerable dependencies | `npm audit` is clean. Run it before each release. |

## Going live (free tier)

| Piece | Service | Notes |
|---|---|---|
| App + API + live bidding | Render free web service | Set up from `render.yaml`. Sleeps after 15 min idle (~1 min to wake). |
| Database | MongoDB Atlas M0 (free) | No automatic backups: run `npm run backup` regularly |
| Photos | Cloudinary free | Required in production; server disks on free hosting are wiped on restart |
| SMS codes | Africa's Talking | Prepaid credit; sandbox for testing |
| Domain | mnada.ke | Points at Render |

Secrets (database password, API keys) are typed into Render's dashboard and never committed.
The server refuses to start in production if SMS or Cloudinary is missing.
