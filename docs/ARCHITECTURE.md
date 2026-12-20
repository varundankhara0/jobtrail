# Architecture and design notes

This document explains how JobTrail works end to end and why it is built this way.

## 1. Following one request: "move an application to Interviewing"

1. **UI.** In `ApplicationsPage.jsx` the user picks *Interviewing* in a row's status
   dropdown. `changeStatus()` updates the row in local state at once (an *optimistic update*)
   and calls `applicationsApi.update(id, { status })`.
2. **API client.** `client/src/api/client.js` → `request()` builds the URL, adds
   `Content-Type: application/json` and `Authorization: Bearer <token>` (from `localStorage`),
   and sends `PATCH /api/applications/:id`.
3. **Dev proxy.** Vite (`client/vite.config.js`) forwards `/api/*` to `http://localhost:5000`.
4. **Global middleware** (`server/src/app.js`): `helmet` (security headers) → `cors` →
   `express.json({ limit: '100kb' })` → router.
5. **Router** (`routes/application.routes.js`):
   - `requireAuth` verifies the JWT, loads the user and sets `req.user`; otherwise 401.
   - `validateObjectId` rejects malformed ids with 400 before they reach MongoDB.
   - `validate(updateApplicationSchema)` runs the Zod schema. Unknown fields, a wrong enum value
     or an empty body give 400 with per-field `details`. Parsed data is put on `req.valid.body`.
6. **Controller** (`controllers/application.controller.js` → `updateApplication`):
   - `findOwnedOr404(id, req.user._id)` queries by **both** id and owner, so another user's
     application gives the same 404 as a missing one and its existence is not revealed.
   - `application.set(req.valid.body)` then `save()`.
7. **Model** (`models/Application.js`): `save()` runs schema validation and the `pre('save')`
   hook, which appends `{ status, changedAt }` to `statusHistory` because `status` changed.
8. **Response:** `200 { data: application }`. `toJSON` replaces `_id` with `id` and removes `__v`.
9. **Back in the UI:** the row is replaced with the server's version and a toast is shown. If the
   request failed, the row is put back to its previous value and an error toast is shown.

Any error thrown in steps 5–7 (Express 5 forwards errors from `async` handlers automatically)
ends up in `middleware/errorHandler.js`, which turns ApiErrors, Mongoose validation/cast errors,
duplicate keys and body-parser errors into the single `{ error: { message, details? } }` shape.

## 2. Backend layers

| Layer | Responsibility | Should not |
| --- | --- | --- |
| `routes/` | Map URL + method to middleware and a controller | contain logic |
| `middleware/` | Cross-cutting concerns: auth, validation, errors | know about specific resources |
| `validators/` | Describe valid input (Zod) | touch the database |
| `controllers/` | Business logic for one request | parse raw input or format errors |
| `models/` | Schema, indexes, document rules (hashing, status history) | know about HTTP |
| `config/` | Read environment, connect to MongoDB | |

`app.js` builds the app **without** listening; `server.js` connects to MongoDB and listens.
Splitting them lets Supertest call the app directly in tests.

## 3. Key decisions

**Validation in two places.** The client validates for quick feedback; the API validates because
the client can't be trusted. Zod's `strictObject` rejects unknown keys, so a request can't set
`owner` or `statusHistory` directly (mass-assignment protection).

**`set()` + `save()` instead of `findOneAndUpdate`.** Update queries skip `save` middleware, so the
status-history hook would not run. Loading the document first costs one extra read but keeps the rule
in one place in the model.

**404 rather than 403 for other users' data.** Answering "forbidden" would confirm the id exists.

**Same 401 message for unknown email and wrong password,** so login can't be used to find out
which emails are registered.

**Regex escaping in search.** User input goes into `new RegExp(...)`. Without `escapeRegex`, a search
for `C++` throws, and a crafted pattern could cause slow regex evaluation (ReDoS). There is a test for this.

**Only `http(s)` job links.** `javascript:alert(1)` is a valid URL, and rendered as `<a href>` it would
run script when clicked. The Zod `z.url({ protocol: /^https?$/ })` check and the client check prevent this.

**Dates as UTC calendar dates.** `<input type="date">` gives `"2026-12-20"`, which JavaScript parses as UTC
midnight. The client formats these with `timeZone: 'UTC'` so users west of UTC don't see the previous day,
and the stats endpoint uses the UTC day for "today".

**`statusHistory` embedded in the application.** History is always read with its application and is small,
so embedding avoids a second collection and a join.

**Indexes.** Every query filters by `owner` first, so compound indexes lead with `owner`
(`{owner, createdAt}` for the default list sort, `{owner, status}` for filters and stats,
`{owner, followUpOn}` for follow-ups).

**Pagination** uses `skip/limit` with a `countDocuments` run in parallel (`Promise.all`). Sorts include
`_id` as a tie-breaker so pages are stable when timestamps are equal.

## 4. Frontend structure

- **Routing** (`App.jsx`): `PublicOnlyRoute` wraps login/register; `ProtectedRoute` wraps everything
  else and redirects to `/login`, remembering the original location (path **and** query string) so the
  user returns there after logging in (`utils/navigation.js`).
- **Session** (`context/AuthContext.jsx`): on load, if a token is stored, `GET /auth/me` checks it.
  Protected pages wait (`checking`) so they never flash the login page. The API client calls the
  registered "unauthorized" handler on any 401, which logs the user out when a token expires.
- **Data fetching** (`hooks/useApi.js`): runs a fetcher when its dependencies change and aborts the
  previous request with an `AbortController`, so a slow old response can't overwrite a newer one
  (for example while typing in the search box).
- **URL as state:** the list's search/status/sort/page live in the query string (`useSearchParams`),
  so refresh, Back/Forward and sharing a link all keep the view. The search box waits 300 ms after the
  last keystroke before updating the URL.
- **Forms:** `ApplicationForm` is controlled. Errors clear as the user edits a field; API field errors
  (`details`) are mapped onto the same fields with `toFieldErrors`. `FormField` wires up `aria-invalid`
  and `aria-describedby` for screen readers.

## 5. Email verification (OTP)

```
register ──▶ user saved (isVerified: false) ──▶ 6-digit code emailed ──▶ /verify-email page
                                                                              │ POST /auth/verify-email
login (unverified) ──▶ 403 EMAIL_NOT_VERIFIED + fresh code ──────────────────┤
                                                                              ▼
                                                    isVerified: true, code removed, JWT issued
```

- **Code generation:** `crypto.randomInt(0, 1_000_000)`, padded to 6 digits. It's cryptographically
  random, unlike `Math.random()`.
- **Storage:** only an HMAC-SHA256 of the code (keyed with the server secret) is saved, with `expiresAt`,
  `sentAt` and `attempts`. The field is `select: false` and removed from JSON. It is compared with
  `timingSafeEqual`.
- **Limits:** codes expire after 10 minutes; after 5 wrong guesses the code is locked (a 6-digit code
  can't be brute-forced in 5 tries); a new code can be requested once per minute; and the auth rate
  limiter applies to all of these endpoints.
- **No account discovery:** verifying an unknown or already-verified email gives the same "Invalid
  verification code", and resend always gives the same reply.
- **No token before verification:** `register` returns no JWT, and `requireAuth` also refuses tokens of
  unverified users.
- **Email delivery** (`services/mailer.js`): Nodemailer over SMTP. Without `SMTP_HOST` the email is
  printed to the console (development), and in tests it is kept in an in-memory outbox that the tests
  read the code from. If sending fails the account is kept, and the user can press *Resend code*.

## 6. Security checklist

- Passwords hashed with bcrypt (10 rounds); hash excluded from queries by `select: false` and from JSON
- Email ownership proven with a one-time code before the account can be used
- JWT signed with a secret from the environment; the server refuses to start in production without one
- `helmet` headers; `x-powered-by` removed
- CORS limited to `CLIENT_ORIGIN`
- JSON body size limit (100 kB)
- Rate limit on `/api/auth/*` (50 requests / 15 min / IP)
- Strict input schemas (no unknown fields), ObjectId validation, regex escaping, URL protocol allow-list
- Ownership checked in every query
- Stack traces and internal messages hidden from clients in production
