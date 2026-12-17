import { createRemoteJWKSet, jwtVerify } from "jose";
import {
  Client,
  DEFAULT_SETTINGS,
  Invoice,
  InvoiceInput,
  Line,
  Product,
  Settings,
  Status,
  addDays,
  num,
  round2,
  stockTaken,
  todayISO,
} from "../shared/model";
import { invoicePage, notFoundPage } from "./invoicePage";

interface Env {
  DB: D1Database;
  ACCESS_TEAM_DOMAIN: string;
  ACCESS_AUD: string;
}

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });


/* ---------------- database setup (runs once, safe to repeat) ---------------- */

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, name TEXT NOT NULL, variant TEXT NOT NULL DEFAULT '', sku TEXT NOT NULL DEFAULT '', price REAL NOT NULL DEFAULT 0, cost REAL, stock REAL NOT NULL DEFAULT 0, low REAL NOT NULL DEFAULT 0, created INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS clients (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', addr TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS invoices (id TEXT PRIMARY KEY, no TEXT NOT NULL UNIQUE, token TEXT NOT NULL UNIQUE, client_id TEXT, once INTEGER NOT NULL DEFAULT 0, cname TEXT NOT NULL DEFAULT '', cphone TEXT NOT NULL DEFAULT '', cemail TEXT NOT NULL DEFAULT '', caddr TEXT NOT NULL DEFAULT '', date TEXT NOT NULL, due TEXT NOT NULL, terms INTEGER NOT NULL DEFAULT 0, disc REAL NOT NULL DEFAULT 0, tax REAL NOT NULL DEFAULT 0, ship REAL NOT NULL DEFAULT 0, notes TEXT NOT NULL DEFAULT '', lines TEXT NOT NULL DEFAULT '[]', applied TEXT NOT NULL DEFAULT '{}', status TEXT NOT NULL DEFAULT 'draft', paid_on TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS invoices_client ON invoices(client_id)`,
];
// Business details carried over from the Claude version of the app.
const START_SETTINGS = { ...DEFAULT_SETTINGS, name: "Bags by NY", phone: "+234 701 761 1237 (WhatsApp)", addr: "Lagos, Nigeria" };

let schemaReady: Promise<void> | null = null;
function ensureSchema(env: Env) {
  if (!schemaReady) {
    schemaReady = env.DB.batch([
      ...SCHEMA.map((s) => env.DB.prepare(s)),
      env.DB.prepare("INSERT OR IGNORE INTO settings (id, data) VALUES (1, ?)").bind(JSON.stringify(START_SETTINGS)),
    ]).then(() => undefined);
    schemaReady.catch(() => (schemaReady = null));
  }
  return schemaReady;
}

/* ---------------- login (Cloudflare Access) ---------------- */

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
let jwksTeam = "";

async function checkAccess(req: Request, env: Env) {
  const host = new URL(req.url).hostname;
  // Local development (npm run dev) runs without Cloudflare Access.
  if (host === "localhost" || host === "127.0.0.1") return;
  const team = (env.ACCESS_TEAM_DOMAIN || "").replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (!team || !env.ACCESS_AUD) throw new HttpError(503, "Login is not set up yet. Finish step 4 of the README.");
  const token = req.headers.get("cf-access-jwt-assertion");
  if (!token) throw new HttpError(401, "Please sign in.");
  if (!jwks || jwksTeam !== team) {
    jwks = createRemoteJWKSet(new URL(`https://${team}/cdn-cgi/access/certs`));
    jwksTeam = team;
  }
  try {
    await jwtVerify(token, jwks, { issuer: `https://${team}`, audience: env.ACCESS_AUD });
  } catch {
    throw new HttpError(401, "Your sign-in has expired. Reload the page.");
  }
}

/* ---------------- input cleaning ---------------- */

const str = (v: unknown, max = 500) => String(v ?? "").trim().slice(0, max);
const isoDate = (v: unknown, fallback: string) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : fallback);

function cleanLines(v: unknown): Line[] {
  if (!Array.isArray(v)) return [];
  return v
    .slice(0, 200)
    .map((l: any) => ({ pid: str(l?.pid, 64), desc: str(l?.desc, 200), sub: str(l?.sub, 200), qty: num(l?.qty), price: round2(num(l?.price)) }))
    .filter((l) => l.pid || l.desc || l.price);
}

function cleanSettings(b: any): Settings {
  return {
    name: str(b?.name, 120),
    email: str(b?.email, 200),
    phone: str(b?.phone, 80),
    addr: str(b?.addr, 400),
    cur: /^[A-Z]{3}$/.test(String(b?.cur)) ? String(b.cur) : "NGN",
    tax: Math.max(0, num(b?.tax)),
    terms: Math.max(0, Math.round(num(b?.terms))),
    prefix: str(b?.prefix, 20),
    next: Math.max(1, Math.round(num(b?.next)) || 1),
    pay: str(b?.pay, 1000),
  };
}

/* ---------------- database helpers ---------------- */

async function getSettings(env: Env): Promise<Settings> {
  const row = await env.DB.prepare("SELECT data FROM settings WHERE id = 1").first<{ data: string }>();
  return { ...DEFAULT_SETTINGS, ...(row ? JSON.parse(row.data) : {}) };
}
const saveSettingsStmt = (env: Env, s: Settings) =>
  env.DB.prepare("INSERT INTO settings (id, data) VALUES (1, ?1) ON CONFLICT(id) DO UPDATE SET data = ?1").bind(JSON.stringify(s));

function rowToInvoice(r: any): Invoice {
  return { ...r, once: !!r.once, lines: JSON.parse(r.lines || "[]"), applied: JSON.parse(r.applied || "{}") };
}

async function getInvoice(env: Env, id: string) {
  const r = await env.DB.prepare("SELECT * FROM invoices WHERE id = ?").bind(id).first();
  if (!r) throw new HttpError(404, "Invoice not found.");
  return rowToInvoice(r);
}

/** Statements that move stock from one "taken" map to another. */
function stockMoves(env: Env, from: Record<string, number>, to: Record<string, number>) {
  const ids = new Set([...Object.keys(from || {}), ...Object.keys(to || {})]);
  const out: D1PreparedStatement[] = [];
  for (const pid of ids) {
    const delta = num(to?.[pid]) - num(from?.[pid]);
    if (delta) out.push(env.DB.prepare("UPDATE products SET stock = stock - ? WHERE id = ?").bind(delta, pid));
  }
  return out;
}

function shareToken() {
  const b = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Turn what the app sent into invoice fields, resolving the client and products. */
async function buildInvoiceFields(env: Env, body: InvoiceInput, issuing: boolean) {
  const lines = cleanLines(body.lines);
  // Keep product links only for products that still exist.
  const pids = [...new Set(lines.map((l) => l.pid).filter(Boolean))];
  if (pids.length) {
    const found = await env.DB.prepare(`SELECT id FROM products WHERE id IN (${pids.map(() => "?").join(",")})`)
      .bind(...pids)
      .all<{ id: string }>();
    const ok = new Set(found.results.map((r) => r.id));
    for (const l of lines) if (l.pid && !ok.has(l.pid)) l.pid = "";
  }
  const once = !!body.once;
  let client_id: string | null = null;
  let c = { cname: "", cphone: "", cemail: "", caddr: "" };
  if (once) {
    c = { cname: str(body.cname, 120), cphone: str(body.cphone, 80), cemail: "", caddr: str(body.caddr, 400) };
  } else if (body.client_id) {
    const row = await env.DB.prepare("SELECT * FROM clients WHERE id = ?").bind(str(body.client_id, 64)).first<Client>();
    if (!row) throw new HttpError(400, "That client no longer exists.");
    client_id = row.id;
    c = { cname: row.name, cphone: row.phone, cemail: row.email, caddr: row.addr };
  }
  if (issuing) {
    if (!c.cname) throw new HttpError(400, once ? "Enter the customer’s name." : "Choose a client before issuing.");
    if (!lines.length) throw new HttpError(400, "Add at least one item.");
  }
  const date = isoDate(body.date, todayISO());
  const terms = Math.max(0, Math.round(num(body.terms)));
  return {
    client_id,
    once: once ? 1 : 0,
    ...c,
    date,
    due: isoDate(body.due, addDays(date, terms)),
    terms,
    disc: Math.min(100, Math.max(0, num(body.disc))),
    tax: Math.max(0, num(body.tax)),
    ship: Math.max(0, round2(num(body.ship))),
    notes: str(body.notes, 2000),
    lines,
  };
}

/* ---------------- API ---------------- */

async function api(req: Request, env: Env, path: string[]): Promise<Response> {
  await checkAccess(req, env);
  const method = req.method;
  const body = method === "GET" || method === "DELETE" ? null : await req.json<any>().catch(() => ({}));
  const [res, id, sub] = path;

  if (res === "state" && method === "GET") {
    const [settings, products, clients, invoices] = await Promise.all([
      getSettings(env),
      env.DB.prepare("SELECT * FROM products ORDER BY name COLLATE NOCASE").all<Product>(),
      env.DB.prepare("SELECT * FROM clients ORDER BY name COLLATE NOCASE").all<Client>(),
      env.DB.prepare("SELECT * FROM invoices ORDER BY date DESC, created DESC").all(),
    ]);
    return json({ settings, products: products.results, clients: clients.results, invoices: invoices.results.map(rowToInvoice) });
  }

  if (res === "settings" && method === "PUT") {
    const s = cleanSettings(body);
    await saveSettingsStmt(env, s).run();
    return json(s);
  }

  if (res === "products") {
    const fields = () => ({
      name: str(body.name, 120),
      variant: str(body.variant, 120),
      sku: str(body.sku, 60),
      price: round2(num(body.price)),
      cost: body.cost === null || body.cost === "" || body.cost === undefined ? null : round2(num(body.cost)),
      stock: num(body.stock),
      low: Math.max(0, num(body.low)),
    });
    if (method === "POST" && !id) {
      const f = fields();
      if (!f.name) throw new HttpError(400, "Give the product a name.");
      const row = { id: crypto.randomUUID(), ...f, created: Date.now() };
      await env.DB.prepare("INSERT INTO products (id,name,variant,sku,price,cost,stock,low,created) VALUES (?,?,?,?,?,?,?,?,?)")
        .bind(row.id, row.name, row.variant, row.sku, row.price, row.cost, row.stock, row.low, row.created)
        .run();
      return json(row, 201);
    }
    if (method === "PUT" && id) {
      const f = fields();
      if (!f.name) throw new HttpError(400, "Give the product a name.");
      const r = await env.DB.prepare("UPDATE products SET name=?,variant=?,sku=?,price=?,cost=?,stock=?,low=? WHERE id=?")
        .bind(f.name, f.variant, f.sku, f.price, f.cost, f.stock, f.low, id)
        .run();
      if (!r.meta.changes) throw new HttpError(404, "Product not found.");
      return json({ ok: true });
    }
    if (method === "POST" && id && sub === "restock") {
      const q = num(body.qty);
      await env.DB.prepare("UPDATE products SET stock = stock + ? WHERE id = ?").bind(q, id).run();
      return json({ ok: true });
    }
    if (method === "DELETE" && id) {
      await env.DB.prepare("DELETE FROM products WHERE id = ?").bind(id).run();
      return json({ ok: true });
    }
  }

  if (res === "clients") {
    const fields = () => ({ name: str(body.name, 120), email: str(body.email, 200), phone: str(body.phone, 80), addr: str(body.addr, 400) });
    if (method === "POST" && !id) {
      const f = fields();
      if (!f.name) throw new HttpError(400, "Give the client a name.");
      const row = { id: crypto.randomUUID(), ...f, created: Date.now() };
      await env.DB.prepare("INSERT INTO clients (id,name,email,phone,addr,created) VALUES (?,?,?,?,?,?)")
        .bind(row.id, row.name, row.email, row.phone, row.addr, row.created)
        .run();
      return json(row, 201);
    }
    if (method === "PUT" && id) {
      const f = fields();
      if (!f.name) throw new HttpError(400, "Give the client a name.");
      await env.DB.prepare("UPDATE clients SET name=?,email=?,phone=?,addr=? WHERE id=?").bind(f.name, f.email, f.phone, f.addr, id).run();
      return json({ ok: true });
    }
    if (method === "DELETE" && id) {
      // Their invoices keep the name and address printed on them.
      await env.DB.batch([
        env.DB.prepare("UPDATE invoices SET client_id = NULL, once = 1 WHERE client_id = ?").bind(id),
        env.DB.prepare("DELETE FROM clients WHERE id = ?").bind(id),
      ]);
      return json({ ok: true });
    }
  }

  if (res === "invoices") {
    // Create: { invoice, issue }
    if (method === "POST" && !id) {
      const issue = !!body.issue;
      const f = await buildInvoiceFields(env, body.invoice || {}, issue);
      const s = await getSettings(env);
      const status: Status = issue ? "sent" : "draft";
      const applied = stockTaken(f.lines, status);
      const inv = {
        id: crypto.randomUUID(),
        no: `${s.prefix}${s.next}`,
        token: shareToken(),
        ...f,
        lines: JSON.stringify(f.lines),
        applied: JSON.stringify(applied),
        status,
        paid_on: "",
        created: Date.now(),
      };
      if (await env.DB.prepare("SELECT 1 FROM invoices WHERE no = ?").bind(inv.no).first())
        throw new HttpError(409, `Invoice number ${inv.no} is already used. Raise “Next number” in Business details.`);
      const cols = Object.keys(inv);
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO invoices (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`).bind(...Object.values(inv)),
        saveSettingsStmt(env, { ...s, next: s.next + 1 }),
        ...stockMoves(env, {}, applied),
      ]);
      return json(await getInvoice(env, inv.id), 201);
    }
    // Edit: { invoice, issue }
    if (method === "PUT" && id) {
      const old = await getInvoice(env, id);
      const status: Status = body.issue && old.status === "draft" ? "sent" : old.status;
      const f = await buildInvoiceFields(env, body.invoice || {}, status !== "draft");
      const applied = stockTaken(f.lines, status);
      const sets = { ...f, lines: JSON.stringify(f.lines), applied: JSON.stringify(applied), status };
      await env.DB.batch([
        env.DB.prepare(`UPDATE invoices SET ${Object.keys(sets).map((k) => `${k}=?`).join(",")} WHERE id=?`).bind(...Object.values(sets), id),
        ...stockMoves(env, old.applied, applied),
      ]);
      return json(await getInvoice(env, id));
    }
    // Change status: { status: "sent" | "paid", date }
    if (method === "POST" && id && sub === "status") {
      const old = await getInvoice(env, id);
      const status = body.status === "paid" ? "paid" : body.status === "sent" ? "sent" : null;
      if (!status) throw new HttpError(400, "Unknown status.");
      if (old.status === "draft" && (!old.cname || !old.lines.length)) throw new HttpError(400, "Add a client and at least one item before issuing.");
      const paid_on = status === "paid" ? isoDate(body.date, todayISO()) : "";
      const applied = stockTaken(old.lines, status);
      await env.DB.batch([
        env.DB.prepare("UPDATE invoices SET status=?, paid_on=?, applied=? WHERE id=?").bind(status, paid_on, JSON.stringify(applied), id),
        ...stockMoves(env, old.applied, applied),
      ]);
      return json(await getInvoice(env, id));
    }
    // Delete: puts its stock back.
    if (method === "DELETE" && id) {
      const old = await getInvoice(env, id);
      await env.DB.batch([env.DB.prepare("DELETE FROM invoices WHERE id = ?").bind(id), ...stockMoves(env, old.applied, {})]);
      return json({ ok: true });
    }
  }

  throw new HttpError(404, "Not found.");
}

/* ---------------- invoice pages (for viewing and saving as PDF) ---------------- */

async function publicInvoice(req: Request, env: Env, token: string) {
  const html = (body: string, status = 200) =>
    new Response(body, {
      status,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-robots-tag": "noindex",
        "referrer-policy": "no-referrer",
        "content-security-policy":
          "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'unsafe-inline'; frame-ancestors 'self'",
      },
    });
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return html(notFoundPage(), 404);
  const r = await env.DB.prepare("SELECT * FROM invoices WHERE token = ?").bind(token).first();
  if (!r) return html(notFoundPage(), 404);
  const embed = new URL(req.url).searchParams.get("embed") === "1";
  return html(invoicePage(rowToInvoice(r), await getSettings(env), embed));
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const parts = url.pathname.split("/").filter(Boolean);
    try {
      if (parts[0] === "api" || parts[0] === "i") await ensureSchema(env);
      if (parts[0] === "api") return await api(req, env, parts.slice(1));
      // Invoice pages sit behind the same login as the app (open them, then save as PDF).
      if (parts[0] === "i" && parts[1] && req.method === "GET") {
        await checkAccess(req, env);
        return await publicInvoice(req, env, parts[1]);
      }
      return new Response("Not found", { status: 404 });
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: "Something went wrong on the server. Try again." }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
