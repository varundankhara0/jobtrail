# JobTrail: a MERN job application tracker

JobTrail helps job seekers keep track of every application they send, from a role they
want to apply for through to an offer. It replaces scattered spreadsheets, bookmarks and
email searches with one place that records where each application stands, when to follow
up, and how the search is going overall.

![Dashboard](docs/screenshots/dashboard.jpg)

## The problem

During a job search it is easy to lose track:

- *Which companies did I already apply to, and for what role?*
- *Did anyone reply? Who should I follow up with this week?*
- *Is my approach working, and what share of my applications get a response?*

JobTrail answers these questions with a personal pipeline of applications, follow-up
reminders on the dashboard, and simple statistics.

## Features

| Area | What it does |
| --- | --- |
| **Accounts** | Register, log in, log out. Passwords are hashed with bcrypt and sessions use JWTs. Every user sees only their own data. |
| **Email verification (OTP)** | After signing up, a 6-digit one-time code is emailed. The account is activated, and the user logged in, only after entering it. Codes expire after 10 minutes, allow 5 wrong attempts, and can be resent once a minute. |
| **Applications (CRUD)** | Add, view, edit and delete applications with company, role, status, location, work mode, job link, applied date, follow-up date and notes. |
| **Status pipeline** | Six stages: Wishlist, Applied, Interviewing, Offer, Rejected, Withdrawn. Change status inline from the list (optimistic update with rollback on failure). |
| **Status history** | Every status change is recorded with a timestamp and shown as a timeline on the detail page. |
| **Search, filter, sort, paginate** | Search by company, role or location; filter by status; sort by newest, oldest, recently updated or company. Filters are stored in the URL, so they survive refreshes and the Back button. |
| **Dashboard** | Totals, interviews, offers, response rate, a pipeline breakdown, follow-ups due in the next 7 days and an overdue follow-up warning. |
| **Validation and errors** | The client and the API both validate input. API errors come back in one JSON shape with per-field messages, which the forms show next to the right input. |
| **Responsive UI** | Works on desktop and mobile. On small screens the table turns into stacked cards. |

### User workflows

1. **Get started:** register, enter the 6-digit code from the verification email, and land on the dashboard. (Or log in with the seeded demo account, which is already verified.)
2. **Track an application:** click *Add application*, fill in the form, save, and you are taken to its detail page.
3. **Update progress:** change the status from the list, or edit the application. Each change is added to the status history.
4. **Stay on top of follow-ups:** set a follow-up date. The dashboard lists the ones due this week and warns about overdue ones, which are also marked red in the list.
5. **Find things:** search, filter by status, or click a pipeline bar on the dashboard to open the list filtered to that status.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, React Router 7, Vite, plain CSS (custom properties, no UI framework) |
| Backend | Node.js (20+), Express 5 |
| Database | MongoDB with Mongoose 9 |
| Validation | Zod 4 (API), matching hand-written checks in the client |
| Auth and security | JSON Web Tokens, bcryptjs, email OTP (Node `crypto` + Nodemailer), helmet, CORS, express-rate-limit |
| Testing | Vitest, Supertest, mongodb-memory-server (API); Vitest, React Testing Library, user-event, jsdom (UI) |
| Tooling | npm workspaces, ESLint 9 (flat config), concurrently |

## Architecture

```
┌──────────────────────────┐        /api/*         ┌─────────────────────────────────────────────┐        ┌──────────┐
│  React SPA (Vite, :5173) │ ───────────────────▶ │  Express API (:5000)                        │ ─────▶ │ MongoDB  │
│                          │   JSON + Bearer JWT   │  helmet → cors → json → routes → errors     │Mongoose│          │
│  pages → hooks → api/    │ ◀─────────────────── │  route → auth → validate(zod) → controller  │ ◀───── │ users,   │
│  AuthContext, Toasts     │   { data } / { error }│                         → model             │        │ apps     │
└──────────────────────────┘                       └─────────────────────────────────────────────┘        └──────────┘
```

In development, Vite proxies `/api` to the Express server, so the browser only talks to one origin.

### Folder structure

```
.
├── client/                      React frontend
│   └── src/
│       ├── api/                 fetch wrapper (client.js) and one module per resource
│       ├── components/          reusable UI: form, field, badge, layout, route guards...
│       ├── context/             AuthContext (session), ToastContext (notifications)
│       ├── hooks/useApi.js      data fetching with loading/error state and request cancellation
│       ├── pages/               one component per route
│       ├── utils/               formatting, validation, navigation helpers
│       └── test/                test setup and helpers
├── server/                      Express API
│   ├── src/
│   │   ├── config/              environment variables and DB connection
│   │   ├── models/              Mongoose schemas (User, Application)
│   │   ├── validators/          Zod schemas for request bodies and queries
│   │   ├── middleware/          auth, validation, error handling
│   │   ├── controllers/         request handlers (business logic)
│   │   ├── routes/              URL → middleware → controller wiring
│   │   ├── services/            email sending and OTP verification logic
│   │   ├── scripts/seed.js      demo data
│   │   ├── app.js               builds the Express app (used by tests)
│   │   └── server.js            connects to MongoDB and starts listening
│   └── tests/                   API integration tests
└── docs/                        architecture notes, testing notes, screenshots
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how a request flows through the
system and why key decisions were made.

### Data model

**User**: `name`, `email` (unique, lowercase), `password` (bcrypt hash, never returned), `isVerified`,
`verification { codeHash, expiresAt, sentAt, attempts }` (the pending OTP, stored only as a hash and never returned), timestamps.

**Application**: `owner` (User id), `company`, `role`, `status`, `location`, `workMode`,
`jobUrl`, `appliedOn`, `followUpOn`, `notes`, `statusHistory[] { status, changedAt }`,
timestamps. Compound indexes on `{owner, createdAt}`, `{owner, status}` and `{owner, followUpOn}`
support the queries the app makes.

### REST API

All `/api/applications` routes need an `Authorization: Bearer <token>` header.

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health check and DB connection status |
| `POST` | `/api/auth/register` | Create an unverified account and email a code → `{ data: { email, verificationRequired: true } }` |
| `POST` | `/api/auth/verify-email` | `{ email, code }` → activates the account → `{ data: { user, token } }` |
| `POST` | `/api/auth/resend-code` | `{ email }` → sends a new code (once per minute) |
| `POST` | `/api/auth/login` | Log in → `{ data: { user, token } }`; unverified accounts get `403` with `code: "EMAIL_NOT_VERIFIED"` and a fresh code |
| `GET` | `/api/auth/me` | Current user |
| `GET` | `/api/applications` | List. Query: `status`, `search`, `sort` (`newest`\|`oldest`\|`updated`\|`company`), `page`, `limit` (max 50) → `{ data: [...], pagination }` |
| `POST` | `/api/applications` | Create |
| `GET` | `/api/applications/stats` | Dashboard statistics |
| `GET` | `/api/applications/:id` | Get one |
| `PATCH` | `/api/applications/:id` | Update any subset of fields |
| `DELETE` | `/api/applications/:id` | Delete → `204 No Content` |

Errors always look like this:

```json
{ "error": { "message": "Validation failed", "details": [{ "field": "company", "message": "Company is required" }] } }
```

Some errors also carry a machine-readable `code` (`EMAIL_NOT_VERIFIED`, `RESEND_COOLDOWN`, `CODE_LOCKED`) that the client uses to decide what to show.

| Status | When |
| --- | --- |
| 400 | Invalid body, query or id; malformed JSON |
| 401 | Missing, invalid or expired token; wrong credentials |
| 403 | Email not verified yet |
| 404 | Unknown route, or an application that doesn't exist **or belongs to someone else** |
| 409 | Email already registered |
| 413 | Body larger than 100 kB |
| 429 | Too many auth attempts; a new code requested within a minute; 5 wrong codes |
| 502 | The verification email could not be sent |

## Setup and installation

### Prerequisites

- **Node.js 20 or newer** (developed on Node 24)
- **MongoDB**: a local server (`mongodb://127.0.0.1:27017`) or a MongoDB Atlas connection string

### Install

```bash
git clone <your-repo-url> jobtrail
cd jobtrail
npm install                         # installs root, server and client (npm workspaces)
cp server/.env.example server/.env  # then edit if needed
```

`server/.env`:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `5000` | API port |
| `MONGO_URI` | `mongodb://127.0.0.1:27017/jobtrail` | MongoDB connection string |
| `JWT_SECRET` | dev-only fallback | **Required in production**; use a long random string |
| `JWT_EXPIRES_IN` | `7d` | Token lifetime |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed CORS origin |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | empty / `587` / `false` | Mail server for verification codes. **Leave `SMTP_HOST` empty in development**: codes are then printed in the API console. Required in production. |
| `MAIL_FROM` | `JobTrail <no-reply@jobtrail.local>` | Sender shown on the emails |

**Sending real emails with Gmail:** turn on 2-step verification for the Google account, create an
*App password* (Google Account → Security → App passwords), then set `SMTP_HOST=smtp.gmail.com`,
`SMTP_PORT=465`, `SMTP_SECURE=true`, `SMTP_USER=<your Gmail address>` and `SMTP_PASS=<the 16-character app password>`.
The file `server/.env` is git-ignored, so the password is never committed.

## Running the application

```bash
npm run seed   # optional: creates demo@jobtrail.dev / Demo@12345 with 12 sample applications
npm run dev    # starts the API on :5000 and the React app on :5173
```

Open <http://localhost:5173>. When you register a new account without SMTP configured, look in the
terminal running the API for a `[mail]` block with your 6-digit code.

| Command (from the root) | What it does |
| --- | --- |
| `npm run dev` | API (auto-restarts on change) and Vite dev server together |
| `npm test` | All API and UI tests |
| `npm run lint` | ESLint across the repo |
| `npm run build` | Production build of the client into `client/dist` |
| `npm start` | Start the API without file watching |
| `npm run seed` | Reset the demo account and its data |

### Tests

```bash
npm test
```

- **API (49 tests)**: real HTTP requests through Supertest against a real MongoDB. By default
  an in-memory MongoDB is started (the first run downloads a MongoDB binary, about 500 MB, and caches it).
  To use an existing server instead, set `MONGO_URI_TEST=mongodb://127.0.0.1:27017`. Each test file
  uses its own throwaway database, which is dropped afterwards.
- **UI (34 tests)**: components and pages rendered in jsdom with a mocked `fetch`.

What is covered and what was tested by hand is listed in [docs/TESTING.md](docs/TESTING.md).

## Screenshots

| | |
| --- | --- |
| ![Login](docs/screenshots/login.jpg) | ![Applications list](docs/screenshots/applications.jpg) |
| **Login** | **Applications**: search, filter, sort, inline status |
| ![Application detail](docs/screenshots/application-detail.jpg) | ![Form validation](docs/screenshots/form-validation.jpg) |
| **Detail and status history** | **Form validation** |
| ![Email verification](docs/screenshots/verify-email.jpg) | |
| **Email verification (OTP)** | |

<img src="docs/screenshots/mobile-applications.jpg" alt="Mobile view" width="220" />

*Mobile layout*

<!-- TODO: add a link to a short screen recording (e.g. Loom / YouTube) of the main workflows. -->

## AI development experience: Code0

<!--
  TODO (Varun): fill this section in from your OWN sessions with the Code0 VS Code extension.
  The assignment asks for 3-5 real activities. For each one, write what you asked Code0,
  how it helped, what you checked yourself, and the outcome. Delete this comment when done.
  Ideas for tasks you can genuinely do with Code0 on this codebase are listed in the table below.
-->

I used the [Code0 VS Code extension](https://marketplace.visualstudio.com/items?itemName=frigga.code0)
during development. Overall: _TODO: 2-3 sentences on how Code0 fit into your workflow, what it was
good at, and where you had to correct it._

| # | Task | How Code0 helped | What I verified independently | Outcome |
| --- | --- | --- | --- | --- |
| 1 | _e.g. Understanding the request flow (route → auth → validate → controller → model)_ | _TODO_ | _TODO_ | _TODO_ |
| 2 | _e.g. Building the `/stats` aggregation endpoint_ | _TODO_ | _TODO_ | _TODO_ |
| 3 | _e.g. Writing or extending the API integration tests_ | _TODO_ | _TODO_ | _TODO_ |
| 4 | _e.g. Debugging the post-login redirect that dropped the original page (see docs/TESTING.md)_ | _TODO_ | _TODO_ | _TODO_ |
| 5 | _e.g. Refactoring validation into shared middleware / reviewing security (regex escaping, URL protocol check)_ | _TODO_ | _TODO_ | _TODO_ |

## Known limitations

- **Token storage:** the JWT is kept in `localStorage`, which is simple but readable by any script
  running on the page. An httpOnly, `SameSite` cookie with CSRF protection would be safer in production.
  There are no refresh tokens, so the user logs in again after `JWT_EXPIRES_IN`.
- **Dates are calendar dates in UTC.** `appliedOn` and `followUpOn` are stored as UTC midnight and
  "today" (for overdue and upcoming follow-ups) is the UTC day, so near midnight the overdue flag can
  appear a few hours early or late for users far from UTC.
- **Follow-up date before applied date** is rejected by the form but not by the API (the API would
  need the stored document to check it on partial updates).
- **Search** uses a case-insensitive regular expression, which is fine at personal scale but cannot use
  an index. A MongoDB text or Atlas Search index would be needed for large data sets.
- **Inline status change while filtering:** after changing an item's status in a filtered list, the item
  stays visible until the list is reloaded.
- **Rate limiting** is in-memory, so it resets on restart and is per-process (a shared store such as
  Redis would be needed behind a load balancer).
- **Unverified accounts are never cleaned up**, and their email stays taken until verified. A scheduled job
  (or a MongoDB TTL index) could remove accounts left unverified for a few days.
- **The email address can't be changed** after signup, so a typo means registering again with the right address.
- No password reset or account deletion yet. Password reset could reuse the same OTP service.
- The client keeps its own copy of the status list (`client/src/constants.js`), which must be kept in sync
  with `server/src/constants.js`.

## Possible next steps

Reminder emails for follow-ups, file attachments (CV / cover letter per application), tags,
CSV export, a Kanban board view with drag-and-drop, and serving the built client from Express
for single-service deployment.
