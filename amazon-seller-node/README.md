# Amazon Seller Intelligence – Cloud AI Platform

A personal dashboard for one Amazon seller. It tracks products, stock, orders, returns and ads, works out the real profit of every SKU, and suggests what to do next. All amounts are in INR (₹).

Built with Node.js, Express, MongoDB (Mongoose) and plain HTML, CSS and JavaScript. There is no build step: everything runs on http://localhost:3000.

## Run it

You need Node.js 20 or newer. MongoDB is optional.

### One click (Windows)

Double-click **`start-app.bat`** in this folder. The app opens in your browser. Keep the black window open while you use the app; close it to stop the app.

The first time, it also creates `.env` with a random `JWT_SECRET`, installs the packages, and loads the demo data. After that it only starts the app, so your data is kept. If the app is already running, it opens the browser again instead of starting a second copy.

### By hand

```bash
cd amazon-seller-node
npm install
cp .env.example .env
npm run seed
npm start
```

In Windows PowerShell, `cp` works the same way. Skip that line if you already have a `.env` file. Then open http://localhost:3000 and log in:

| | |
|---|---|
| Email | `seller@demo.com` |
| Password | `Demo@1234` |

## Commands

| Command | What it does |
|---|---|
| `npm start` | Starts the server |
| `npm run dev` | Starts the server and restarts it when backend code changes |
| `npm run seed` | **Replaces all app data** with demo data: 12 products, about 870 orders over 90 days, returns, stock movements, purchase orders, ad campaigns and insights |
| `npm run clear` | **Deletes all app data** and keeps only your login, ready for your own entries |
| `npm test` | Runs the automated tests on a temporary store. Your data is not touched |

The demo dates are relative to the day you run `npm run seed`. If the "7 days" view looks empty later, run it again.

## Settings

All settings are in `.env`. Restart the server after a change.

| Setting | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | Port of the website and API |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/amazon_seller_intelligence` | Local MongoDB or Atlas address |
| `FORCE_JSON_DB` | `false` | `true` skips MongoDB and uses the JSON file |
| `SELLER_NAME`, `SELLER_EMAIL`, `SELLER_PASSWORD` | demo account | Your login. To change the password, edit it here |
| `JWT_SECRET` | empty | Signs the login cookie. When empty, you must log in again after each restart |
| `JWT_EXPIRES_HOURS` | `12` | How long a login lasts |
| `COOKIE_SECURE` | `false` | Set to `true` when the site runs on HTTPS |
| `TARGET_ACOS` | `30` | Campaigns above this ACOS (%) are flagged |
| `LLM_API_KEY` | empty | Reserved for a future cloud AI upgrade. Nothing uses it today |

To create a `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Before putting the app online, change the email, password and `JWT_SECRET`.

## MongoDB

**Local:** install MongoDB Community Server and make sure its service is running. The default address works without changes, and the database is created on first use.

**Atlas (cloud):**

1. Create a free cluster at https://www.mongodb.com/atlas.
2. Under *Database Access*, add a database user with a password.
3. Under *Network Access*, allow your current IP address.
4. Copy the connection string into `.env` and add the database name before the `?`:

   ```
   MONGODB_URI=mongodb+srv://USER:PASSWORD@CLUSTER.mongodb.net/amazon_seller_intelligence?retryWrites=true&w=majority
   ```

   Special characters in the password must be URL-encoded, for example `@` becomes `%40`.

**No MongoDB:** if the database cannot be reached when the server starts, the app uses `data/mock-db.json` instead and shows a yellow notice. `npm run seed` fills both stores, so an offline demo has data too.

The two stores are not synchronised afterwards. Orders entered in offline mode stay in the JSON file and do not move to MongoDB.

## Where things are

```
server.js            Start: connect the store, prepare the login, listen
start-app.bat        One-click start for Windows
src/config           Settings from .env
src/models           8 Mongoose schemas
src/store            MongoDB and JSON versions of the same small data interface
src/services         Business rules: profit, stock, orders, returns, ads, alerts, forecast, AI
src/routes           REST API
src/middleware       Login check and central error handling
public               Login page, app shell, CSS and one JavaScript module per page
scripts              seed and clear
tests                Unit and API tests
docs                 Project report
```

The full write-up, with formulas, data dictionary, API list and viva questions, is in [docs/PROJECT_REPORT.md](docs/PROJECT_REPORT.md).

## Troubleshooting

| Problem | Fix |
|---|---|
| `Port 3000 is already in use` | Stop the other program, or set another `PORT` in `.env` |
| Yellow "Offline mode" notice | Start MongoDB, check `MONGODB_URI`, then restart the server |
| "Wrong email or password" | Use the `SELLER_EMAIL` and `SELLER_PASSWORD` from `.env`, then restart |
| "Too many failed logins" | Wait 15 minutes or restart the server |
| Charts are missing | Chart.js loads from the internet. Offline, each chart is shown as a table |
