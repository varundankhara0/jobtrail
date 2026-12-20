# Testing

## Automated tests

Run everything from the repository root:

```bash
npm test
```

### API: `server/tests` (49 tests)

Integration tests send real HTTP requests to the Express app with Supertest. They run against a real
MongoDB (an in-memory server by default, or `MONGO_URI_TEST`), with a separate database per test file.
Data is cleared after every test.

| File | Covers |
| --- | --- |
| `app.test.js` | Health check, JSON 404 for unknown routes, malformed JSON → 400, security headers |
| `auth.test.js` | Register (account unverified, no token, password hashed, code emailed and stored only as a hash), duplicate email → 409, field errors, unknown fields rejected, login (case-insensitive email), identical 401 for wrong password and unknown email, unverified login → 403 with a fresh code (respecting the cooldown); verify-email (success logs in and is single-use, wrong code, lock after 5 attempts, expired code, unknown email, code format); resend-code (cooldown, new code replaces the old one, same reply for unknown/verified emails); `/me` with missing, tampered, deleted-user and unverified-user tokens |
| `applications.test.js` | Auth required; create with defaults; validation (required fields, bad status, bad date, non-URL and `javascript:` links, unknown fields such as `owner`); list scoped to the owner; filter, search (company/role/location, regex characters treated literally), sort, pagination, query validation; get/update/delete; malformed vs. missing ids; other users get 404 and cannot change data; status history appended only when status changes; empty update rejected; stats (counts, response rate, overdue and 7-day follow-ups, per-user isolation) |

### UI: `client/src/**/*.test.*` (34 tests)

| File | Covers |
| --- | --- |
| `utils/validation.test.js` | Application and registration validation rules |
| `api/client.test.js` | Auth header, query string building, 204 handling, ApiError with field details, network-failure message, logout on 401 |
| `components/ApplicationForm.test.jsx` | Required-field errors, errors clearing while typing, trimmed payload with null dates, API field errors shown on the right fields |
| `pages/LoginPage.test.jsx` | Empty-form message, API error shown, token stored and redirect to dashboard, redirect back to the originally requested page with its query string |
| `pages/VerifyEmailPage.test.jsx` | Successful verification stores the token and continues, wrong code error, code format check, resend with cooldown, register → verify page without logging in, unverified login → verify page |
| `pages/ApplicationsPage.test.jsx` | Rendering the list, status filter read from and written to the URL, empty state, rollback of a failed inline status change |

## Manual end-to-end check

Done in a browser against the real API and a local MongoDB, using the seeded demo account:

| Workflow | Result |
| --- | --- |
| Log in with a wrong password, then the right one | Error shown, then dashboard |
| Dashboard numbers match the seed data (12 total, 50% response rate, 1 overdue, 5 follow-ups this week) | Pass |
| Applications list: pagination (page 2), search "node", inline status change with toast, overdue item in red | Pass |
| Add application: empty submit, `javascript:` link, follow-up before applied date | All three errors shown, nothing sent |
| Add application with valid data | Redirected to detail page with one history entry |
| Edit: change status to Offer and clear follow-up date | Saved; history shows Applied → Offer; date shows "-" |
| Delete | Confirmation, toast, back to list; the old URL now shows "Application not found" |
| `/applications/garbage` and `/nope` | "Application not found" and "Page not found" |
| Log out, then open `/applications?status=offer` | Redirected to login |
| Register with an existing email (different case) and mismatched passwords | "Passwords do not match", then "An account with this email already exists" |
| Re-seed while logged in (the token's user no longer exists) and reload | Logged out cleanly to the login page |
| Register a new account, enter a wrong code, then the code printed in the API console | "Invalid verification code", then logged in to an empty dashboard |
| Mobile width (375 px) | Table becomes stacked cards; top bar fits |

## Bugs found and fixed during testing

1. **API started on the wrong port under a process manager.** The preview tool sets `PORT=5173` for
   the whole process tree, so the API tried to use the same port as Vite and every `/api` call failed
   with 502. *Fix:* run the API and the client as separate processes in that environment, and make the
   proxy target configurable (`API_PROXY_TARGET`). (`npm run dev` from a normal shell was not affected.)
2. **Login did not return the user to the page they asked for.** Found while writing a test for it:
   when login set the user, `PublicOnlyRoute` immediately redirected to `/`, which ran before the login
   page's own redirect. *Fix:* both now use the same `redirectTargetFrom(location)` helper, which also
   keeps the query string (e.g. `?status=offer`). A regression test covers it.
3. **Form fields stretched** when a neighbouring field in the same grid row showed a hint. *Fix:*
   `align-items: start` on the form and dashboard grids.
4. **Mobile table cells** split their label and content badly. *Fix:* stacked label above value on
   small screens; brand text hidden so the top bar fits (the link keeps an `aria-label`).
5. **Dependency audit.** The first install pulled Mongoose 8 and Zod 3, which `npm audit` flagged
   (MongoDB driver and Zod advisories). Upgraded to Mongoose 9 and Zod 4 and adapted the schemas;
   `npm audit` now reports 0 vulnerabilities.

## Known limitations

See the *Known limitations* section of the [README](../README.md#known-limitations).
