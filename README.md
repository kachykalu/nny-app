# NNY — inventory & invoices

Inventory, clients and invoices for Bags by NY. React + Ant Design front end, a Cloudflare Worker API, a D1 database, and Cloudflare Access for login. Invoices go to clients as a PDF or WhatsApp text.

## How it fits together

| Piece | What it does |
|---|---|
| `src/` | The app's screens (React + Ant Design) |
| `worker/` | API under `/api/*` and public invoice pages under `/i/*` |
| `shared/` | Totals, dates and money formatting used by both |
| D1 `nny-db` | The database. The Worker creates its tables on first use. |
| Cloudflare Access | Your login: a one-time code sent to your email |

## Deploy from GitHub (one-time setup)

### 1. Connect the repo
Cloudflare dashboard → **Workers & Pages** → **Create** → **Import a repository** → pick this repo.
- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`

Save and deploy. Every push to `main` redeploys automatically.

### 2. Database
The first deploy creates the D1 database `nny-db` for you. If the build log instead says a `database_id` is missing:
**Storage & Databases → D1 → Create** a database named `nny-db`, then send Claude its ID (or paste it into `wrangler.jsonc` as `"database_id": "…"` under `d1_databases`) and redeploy.

### 3. Open it
Your app is at `https://app.nny.workers.dev`. Until step 4 is done it shows **“Login is not set up yet.”** This is deliberate: no data is reachable without a login.

### 4. Turn on the login (Cloudflare Access)
Everything, including invoice pages, sits behind your login. Clients get invoices as a PDF or WhatsApp text, not a link.
1. On the `app` Worker, open **Access** → **Manage access**. Scope: **All traffic**.
2. Policy: **Allow** only your own email address (not a whole email domain). Add staff emails later.
3. Copy the **AUD tag** and **JWKS** URL from **Application values** and send them to Claude, or put them in `wrangler.jsonc` under `vars` (`ACCESS_AUD`, and the team domain from the JWKS URL as `ACCESS_TEAM_DOMAIN`). Push to redeploy.

### Sending an invoice
Open it → **WhatsApp** (sends the invoice as text) or **PDF / Print** → *Save as PDF* → send the file.

## Working on it locally
```bash
npm install
npm run dev        # http://localhost:5173, uses a local database, no login needed
```

## The Claude version
`npm run build:artifact` builds the same screens to `dist-artifact/` for the Claude artifact, where data lives in the artifact instead of D1 (`src/api.artifact.ts`).
