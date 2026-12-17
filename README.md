# NNY — inventory & invoices

Inventory, clients and invoices for Bags by NY. React + Ant Design front end, a Cloudflare Worker API, a D1 database, and Cloudflare Access for login. Every invoice gets a private share link (`/i/…`) that clients can open without logging in.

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
Your app is at `https://nny-app.<your-subdomain>.workers.dev`. Until step 4 is done it shows **“Login is not set up yet.”** This is deliberate: no data is reachable without a login.

### 4. Turn on the login (Cloudflare Access)
1. Dashboard → **Zero Trust**. If it's your first time, pick a team name and the **Free** plan.
2. **Access → Applications → Add an application → Self-hosted**.
   - Name: `NNY app`
   - Domain: your `nny-app.<subdomain>.workers.dev` hostname
   - Policy: **Allow**, rule **Emails** = your email (add staff emails here later)
3. Add a **second** self-hosted application for the same hostname with path `i/*`, policy action **Bypass**, rule **Everyone**. This keeps invoice links open to clients.
4. Open the first application's settings and copy:
   - **Application Audience (AUD) Tag**
   - your **team domain**, e.g. `yourteam.cloudflareaccess.com`
5. Send both to Claude (or put them in `wrangler.jsonc` under `vars`) and redeploy.

Reload the app: you'll be asked for your email and a code, then you're in.

## Working on it locally
```bash
npm install
npm run dev        # http://localhost:5173, uses a local database, no login needed
```

## The Claude version
`npm run build:artifact` builds the same screens to `dist-artifact/` for the Claude artifact, where data lives in the artifact instead of D1 (`src/api.artifact.ts`).
