# Nairobi Auction

A furniture auction marketplace for students in Nairobi. Students list a desk, bed or fridge they are moving out with, others bid for 48 hours, and the highest bidder wins.

## Run it locally

```bash
npm install
cp .env.example .env        # then fill in JWT_SECRET (instructions inside)
npm run seed                # demo data. Wipes users/items/bids in that database
npm run dev                 # API on http://localhost:5000, restarts on file changes
npm test                    # 46 automated tests, each with its own throwaway database
```

Demo logins after seeding (password `password123`): seller `0712345678`, buyer `0700111222`.

In development nothing real is sent: SMS codes are printed in the server terminal, and
M-Pesa payments are simulated (the "buyer" approves 4 seconds after the prompt).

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
    payments.js          M-Pesa deposits + Safaricom callback
  middleware/            Code that runs before routes
    auth.js              session cookies: who is this request from?
    validate.js          rejects badly-shaped input before it reaches a route
    security.js          rate limits + cross-site request guard
    errors.js            turns any error into a safe JSON reply
  services/
    images.js            photo checks, metadata stripping, storage
    auctionCloser.js     ends auctions on time, records winners, starts deposit clock
    otp.js               SMS verification codes
    sms.js               Africa's Talking SMS (or terminal output in dev)
    mpesa.js             Safaricom Daraja STK Push (or simulation in dev)
    realtime.js          live updates over WebSockets (socket.io)
    notify.js            save + push a notification
  utils/                 small helpers (what is public about a user, etc.)
  seed.js                demo data for development
tests/                   automated checks for every rule above
```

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
| POST | `/api/payments/deposit` | auction winner | start M-Pesa deposit (PIN prompt on phone) |
| GET | `/api/payments/:id` | owner | payment status |
| POST | `/api/payments/mpesa/callback/:secret` | Safaricom | payment result |

**Live events** (socket.io, same origin). The client sends `watch` / `unwatch` with an item id.
The server pushes `bid` and `closed` to an item's watchers, and `notification`, `message`
and `payment` to the signed-in user's own devices.
| GET | `/api/health` | anyone | is the server and database up |

## Auction rules

- Auctions last 48 hours.
- The first bid must be at least the starting price. After that, each bid must beat the current price by **KES 50 or 5%, whichever is more**.
- You can't bid on your own item or outbid yourself.
- **Anti-sniping:** a bid in the last 2 minutes pushes the end time to 2 minutes from that bid.
- Once someone has bid, the seller can only edit the description, location and trade-in flag, and can't delete the listing.
- When time runs out the item becomes **sold** (the highest bidder wins and can see the seller's phone) or **expired** (no bids).
- The winner has 24 hours to pay an M-Pesa **deposit** of 10% of the price (min KES 100, max KES 2,000) to secure the item.

## Security, in plain terms

| Threat | Defence |
|---|---|
| Someone steals your login | Sessions live in an `httpOnly` cookie that page scripts can't read. They expire after 7 days and can be revoked on every device. |
| Password database leaks | Passwords are bcrypt-hashed (cost 12), so they can't be reversed. |
| Password guessing | 10 login attempts per 15 minutes per IP address. |
| Probing which phone numbers have accounts | Unknown number and wrong password give the same error and take the same time. |
| Evil website makes your browser bid | `SameSite` cookies plus an Origin check on every change. |
| Injected scripts (XSS) | Content-Security-Policy header. The new frontend will render user text safely. |
| NoSQL injection, junk input | Every request body and query is validated by a strict schema. |
| Two bids at the same instant both "win" | Atomic check-and-update in MongoDB, covered by tests. |
| Seller edits price or expiry after bidding | Whitelisted editable fields, locked once bids exist. |
| Phone numbers scraped | Never public. Shown only to signed-in users on an item page, and to auction winners. |
| Malicious "image" uploads or GPS leaks in photos | Every photo is decoded and re-encoded. Metadata is stripped and the size is capped. |
| Fake accounts with other people's numbers | Sign-up requires a 6-digit SMS code. Codes are hashed, single-use, expire after 10 minutes, die after 5 wrong guesses, and are limited to 1 per minute and 5 per hour per number. |
| Forged "payment succeeded" messages | Secret callback URL, only payments we started, exact amount match, and a direct confirmation query to Safaricom before marking anything paid. Replays are ignored. |
| Reading other people's chats or payments | Every lookup is scoped to its participants. Others get a 404 that looks like "doesn't exist". |
| Vulnerable dependencies | `npm audit` is clean. Run it before each release. |
