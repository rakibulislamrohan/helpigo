# HelpiGo

**On-demand local helpers for Dhaka — post *any* task in your own words.**

Arogga delivers medicine, Chaldal delivers groceries, Pathao delivers parcels and rides.
Each covers one fixed category. HelpiGo lets a customer post a **custom task**:
"stand in the DESCO queue and pay my bill" or "buy medicine for my father and bring it to his house".
A verified helper nearby accepts it, and the customer sees the full price before confirming.

Final-year project · HTML/CSS/JavaScript · Node.js + Express · SQLite · Socket.io

---

## Quick start

```bash
npm install
cp .env.example .env      # set JWT_SECRET to a long random string
npm run seed:reset        # clean demo data
npm start                 # http://localhost:3000
```

Requires Node.js 18 or newer (tested on Node 26).

| Command | What it does |
|---|---|
| `npm start` | Run the server |
| `npm run dev` | Run and restart on file changes |
| `npm run seed` | Add demo accounts and sample tasks (keeps existing data) |
| `npm run seed:reset` | **Wipe all data**, then seed — use before every demo |
| `npm test` | API tests on a throw-away in-memory database |

### Demo accounts (password `password123`)

| Role | Phone | Notes |
|---|---|---|
| Admin | 01700000000 | Log in at `/login.html#admin` |
| Customer | 01711111111 | Tania Rahman — no active task, ready to post one |
| Customer | 01733333333 | Nusrat Karim — has one open request |
| Helper | 01722222222 | Rafiq Ahmed — verified, online |
| Helper | 01744444444 | Shakil Hossain — **pending**; verify him in the admin console |

### Demo flow (about 5 minutes)

Open three browser windows: customer, helper (a private window) and admin (another browser).

1. **Customer** → *Post a custom task* → describe the task → the price updates live → *Confirm*.
2. **Helper** — the request appears instantly with the description → *Accept*.
3. Helper: *I'm at the pickup point* → *Upload receipt* (real amount) → *Add transport expense*.
4. **Customer** — sees the receipt and the extra fare request → *Approve*. The total updates.
5. Helper: *Start delivery* → *Complete*. Customer rates the helper.
6. **Admin** — Overview shows the revenue; *Helper verification* → open Shakil's NID → *Approve*;
   *Task monitor* shows every task; *Users* → block / unblock an account.

---

## Features

**Customer** — custom or standard tasks (grocery, medicine, shopping, parcel, errands, emergency) ·
live price quote · live task tracking · approve or decline extra fares · receipt visible ·
cancel · rate the helper · saved addresses · default payment (bKash, Nagad, Cash, Online).

**Helper** — sign up with NID front/back and photo · online/offline switch · live task requests
with the customer's description · accept/skip · step-by-step status · receipt upload with the actual
amount · transport expense requests · weekly earnings chart · ratings.

**Admin** — KPIs (revenue, active tasks, custom-task share, payouts) · helper NID verification ·
task monitor with cancel and receipt view · block/unblock users (they are signed out at once).

**Built-in rules**
- Price = shopping + ৳100 helper fee + ৳15/km + transport + ৳10 platform fee (`lib/pricing.js`).
- The helper earns the fee + distance part; transport is passed through; the platform keeps ৳10.
- Helpers can't accept tasks until an admin verifies their NID (`AUTO_VERIFY_HELPERS=true` skips this).
- One helper per task (atomic `UPDATE … WHERE helper_id IS NULL`); one active task per helper and per customer.
- A receipt is required before delivery when there is shopping; the receipt amount replaces the estimate.
- An extra fare only counts after the customer approves it; it replaces the estimate (never charged twice).
- A task can't be completed while an expense is waiting for approval.

---

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (HTML · CSS · JavaScript)"]
    C[Customer dashboard<br/>book-task]
    H[Helper dashboard]
    A[Admin console]
    AC[api-client.js<br/>fetch + JWT + Socket.io]
    C --- AC
    H --- AC
    A --- AC
  end

  subgraph Server["Node.js server"]
    EX[Express REST API<br/>/api/auth · customer · tasks · helper · admin · files]
    MW[Middleware<br/>helmet · rate limit · JWT auth · role check]
    RT[Socket.io<br/>rooms: user:id · helpers · admins]
    PR[lib/pricing.js]
  end

  DB[(SQLite<br/>better-sqlite3)]
  UP[/uploads/<br/>NID · receipts — private/]

  AC -- HTTPS JSON --> MW --> EX
  AC <-- "refresh" events --> RT
  EX --> PR
  EX --> DB
  EX --> UP
  EX -- emit --> RT
```

**Live updates:** when something changes (new task, accept, receipt, approval, verification, block),
the server sends a small `refresh` event to the affected rooms, and those pages re-fetch from the REST API.
The REST API stays the single source of truth. If the socket drops, pages poll every 20–30 seconds.

**Security:** bcrypt passwords · JWT (7 days) · role checks on every route · blocked accounts rejected on
every request · rate limits on login · helmet CSP · all user text escaped before rendering (XSS) ·
NID images and receipts are never public (served only to the owner, the task parties or an admin).

---

## Database (ER diagram)

```mermaid
erDiagram
  USERS ||--o| HELPER_PROFILES : "helper has"
  USERS ||--o{ ADDRESSES : saves
  USERS ||--o{ TASKS : "posts (customer)"
  USERS |o--o{ TASKS : "does (helper)"
  TASKS ||--o{ EXPENSES : "extra fares"
  TASKS ||--o{ TASK_REJECTIONS : "skipped by"
  USERS ||--o{ TASK_REJECTIONS : skips
  USERS ||--o{ NOTIFICATIONS : receives

  USERS {
    int id PK
    text role "customer | helper | admin"
    text name
    text phone UK
    text email UK
    text area
    text password_hash
    text payment_method
    int blocked
  }
  HELPER_PROFILES {
    int user_id PK,FK
    text travel "JSON list"
    text nid
    text nid_front
    text nid_back
    text photo
    int verified
    int available
  }
  ADDRESSES {
    int id PK
    int user_id FK
    text label
    text line
  }
  TASKS {
    int id PK
    int customer_id FK
    int helper_id FK
    text service "custom | grocery | ..."
    text notes "custom task description"
    text pickup
    text dropoff
    real km
    text status "posted > accepted > pickup > delivery > completed | cancelled"
    int shopping_est
    int shopping_actual
    int service_fee
    int distance_fee
    int transport_fee
    int platform_fee
    int helper_earning
    text receipt
    int rating
  }
  EXPENSES {
    int id PK
    int task_id FK
    int amount
    text status "pending | approved | declined"
  }
  TASK_REJECTIONS {
    int task_id PK,FK
    int helper_id PK,FK
  }
  NOTIFICATIONS {
    int id PK
    int user_id FK
    text title
    text body
    int is_read
  }
```

---

## Project structure

```
server.js            Express app, security middleware, Socket.io
db.js                SQLite schema + migrations
lib/                 pricing, realtime, notify, views (API response shapes), uploads, OTP, validation
middleware/auth.js   JWT + role + blocked-account checks
routes/              auth · customer · tasks · helper · admin · files
public/              homePage, login, signup, customerDashboard, book-task, helper-dashboard, admin
scripts/seed.js      demo data (--reset wipes first)
tests/api.test.js    node:test API tests
```

---

## API

All JSON. Send `Authorization: Bearer <token>` except on `/api/auth/*`.

| Method | URL | Role | Purpose |
|---|---|---|---|
| POST | /api/auth/register | public | multipart: role, name, phone, email, area, password; helper also nid, travel[], nid_front, nid_back, photo |
| POST | /api/auth/login | public | `{identifier, role, password}` or `{identifier, role, otp}` |
| POST | /api/auth/otp/send | public | `{phone}` — demo prints the code in the server console |
| GET | /api/auth/me | any | current user |
| GET | /api/customer/dashboard | customer | active task, approval, costs, orders, addresses, notifications |
| PUT | /api/customer/payment | customer | `{method}` |
| GET · POST · DELETE | /api/customer/addresses(/:id) | customer | saved addresses |
| POST | /api/customer/notifications/read | customer | mark all read |
| POST | /api/tasks/quote | customer | price preview |
| POST | /api/tasks | customer | `{service, notes, pickup, dropoff, area, distance_km, shopping_est, vehicle?, payment_method?}` |
| GET | /api/tasks · /api/tasks/:id | customer | history · one task |
| POST | /api/tasks/:id/approve · decline · cancel | customer | extra fare decision · cancel |
| POST | /api/tasks/:id/rating | customer | `{rating 1–5, review?}` |
| GET | /api/helper/dashboard | helper | stats, week, requests, active task, recent |
| PUT | /api/helper/availability | helper | `{available}` |
| POST | /api/helper/requests/:id/accept · reject | helper | |
| POST | /api/helper/tasks/:id/status | helper | accepted → pickup → delivery |
| POST | /api/helper/tasks/:id/receipt | helper | multipart: receipt, amount |
| POST | /api/helper/tasks/:id/expenses | helper | `{amount, note}` |
| POST | /api/helper/tasks/:id/complete | helper | |
| POST | /api/helper/notifications/read | helper | mark all read |
| GET | /api/admin/stats | admin | KPIs |
| GET | /api/admin/helpers?status=pending·verified·all | admin | helpers + document flags |
| POST | /api/admin/helpers/:id/verify | admin | `{verified}` |
| GET | /api/admin/tasks?status=active·completed·cancelled·all | admin | task monitor |
| POST | /api/admin/tasks/:id/cancel | admin | cancel and notify both sides |
| GET | /api/admin/users?role=customer·helper | admin | users |
| POST | /api/admin/users/:id/block | admin | `{blocked}` |
| GET | /api/files/helper/:id/:field · /api/files/receipt/:taskId | auth | private images |

---

## Next phase (not in this version)

PostgreSQL for multi-server scale · bKash/Nagad payment gateway · real SMS OTP ·
Google Maps distance and live helper location · Android/iOS app · HelpiGo Plus subscription
and family plans for relatives abroad.
