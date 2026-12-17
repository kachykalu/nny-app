// Data layer for the Claude artifact version: same calls as the Cloudflare API,
// stored in the artifact's own database instead of D1.
import {
  DEFAULT_SETTINGS,
  addDays,
  num,
  round2,
  stockTaken,
  todayISO,
  type Client,
  type Invoice,
  type InvoiceInput,
  type Line,
  type Product,
  type Settings,
  type Status,
} from "../shared/model";

export type AppState = { settings: Settings; products: Product[]; clients: Client[]; invoices: Invoice[] };

declare global {
  interface Window { claude?: { use: (name: string) => Promise<any> } }
}

let dbp: Promise<any> | null = null;
function getDb() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("Can’t reach your records yet. Check your connection and reload.")), 15000);
      const go = async () => {
        if (!window.claude?.use) return setTimeout(go, 100);
        const db = await window.claude.use("db");
        clearTimeout(t);
        db ? resolve(db) : reject(new Error("Open this page signed in to Claude to load your records."));
      };
      go();
    });
    dbp.catch(() => (dbp = null));
  }
  return dbp;
}

class ApiError extends Error {}
const fail = (m: string): never => { throw new ApiError(m); };
const str = (v: unknown, max = 500) => String(v ?? "").trim().slice(0, max);
const isoDate = (v: unknown, fb: string) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : fb);

/* ----- reading, with older records converted to the current shape ----- */

const toProduct = (id: string, d: any): Product & { sample?: boolean } => ({
  id,
  name: String(d.name ?? ""),
  variant: String(d.variant ?? ""),
  sku: String(d.sku ?? ""),
  price: num(d.price),
  cost: d.cost === "" || d.cost == null ? null : num(d.cost),
  stock: num(d.stock),
  low: num(d.low),
  created: num(d.created),
  ...(d.sample ? { sample: true } : {}),
});
const toClient = (id: string, d: any): Client & { sample?: boolean } => ({
  id,
  name: String(d.name ?? ""),
  email: String(d.email ?? ""),
  phone: String(d.phone ?? ""),
  addr: String(d.addr ?? ""),
  created: num(d.created),
  ...(d.sample ? { sample: true } : {}),
});
const toInvoice = (id: string, d: any): Invoice & { sample?: boolean } => ({
  id,
  no: String(d.no ?? ""),
  token: id,
  client_id: (d.client_id ?? d.client) || null,
  once: !!d.once,
  cname: String(d.cname ?? ""),
  cphone: String(d.cphone ?? ""),
  cemail: String(d.cemail ?? ""),
  caddr: String(d.caddr ?? ""),
  date: String(d.date ?? todayISO()),
  due: String(d.due ?? d.date ?? todayISO()),
  terms: num(d.terms),
  disc: num(d.disc),
  tax: num(d.tax),
  ship: num(d.ship),
  notes: String(d.notes ?? ""),
  lines: (Array.isArray(d.lines) ? d.lines : []).map((l: any) => ({ pid: l.pid || "", desc: String(l.desc ?? ""), sub: String(l.sub ?? ""), qty: num(l.qty), price: num(l.price) })),
  applied: d.applied && typeof d.applied === "object" ? d.applied : {},
  status: (["draft", "sent", "paid"].includes(d.status) ? d.status : "draft") as Status,
  paid_on: String(d.paid_on ?? d.paidOn ?? ""),
  created: num(d.created),
  ...(d.sample ? { sample: true } : {}),
});
const strip = <T extends { id: string }>(x: T) => { const { id, ...rest } = x; return rest; };

async function readAll(): Promise<AppState> {
  const db = await getDb();
  const [p, c, i, b] = await Promise.all([
    db.collection("products").get(),
    db.collection("clients").get(),
    db.collection("invoices").get(),
    db.doc("meta/biz").get(),
  ]);
  const products = p.docs.map((d: any) => toProduct(d.id, d.data())).sort((a: Product, b: Product) => a.name.localeCompare(b.name) || a.variant.localeCompare(b.variant));
  const clients = c.docs.map((d: any) => toClient(d.id, d.data())).sort((a: Client, b: Client) => a.name.localeCompare(b.name));
  const invoices = i.docs.map((d: any) => toInvoice(d.id, d.data())).sort((a: Invoice, b: Invoice) => b.date.localeCompare(a.date) || b.created - a.created);
  const raw = b.exists ? b.data() : {};
  const settings: Settings = { ...DEFAULT_SETTINGS, ...raw, tax: num(raw.tax ?? DEFAULT_SETTINGS.tax), terms: num(raw.terms ?? DEFAULT_SETTINGS.terms), next: num(raw.next ?? DEFAULT_SETTINGS.next) };
  return { settings, products, clients, invoices };
}

/* ----- writing ----- */

async function moveStock(state: AppState, from: Record<string, number>, to: Record<string, number>) {
  const db = await getDb();
  for (const pid of new Set([...Object.keys(from || {}), ...Object.keys(to || {})])) {
    const delta = num(to?.[pid]) - num(from?.[pid]);
    const p = state.products.find((x) => x.id === pid);
    if (delta && p) await db.doc("products/" + pid).update({ stock: Math.round((p.stock - delta) * 1000) / 1000 });
  }
}

function cleanLines(v: unknown, products: Product[]): Line[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((l: any) => ({ pid: str(l?.pid, 64), desc: str(l?.desc, 200), sub: str(l?.sub, 200), qty: num(l?.qty), price: round2(num(l?.price)) }))
    .filter((l) => l.pid || l.desc || l.price)
    .map((l) => (l.pid && !products.some((p) => p.id === l.pid) ? { ...l, pid: "" } : l));
}

function invoiceFields(state: AppState, body: InvoiceInput, issuing: boolean) {
  const lines = cleanLines(body.lines, state.products);
  const once = !!body.once;
  let client_id: string | null = null;
  let c = { cname: "", cphone: "", cemail: "", caddr: "" };
  if (once) c = { cname: str(body.cname, 120), cphone: str(body.cphone, 80), cemail: "", caddr: str(body.caddr, 400) };
  else if (body.client_id) {
    const row = state.clients.find((x) => x.id === body.client_id) || fail("That client no longer exists.");
    client_id = row.id;
    c = { cname: row.name, cphone: row.phone, cemail: row.email, caddr: row.addr };
  }
  if (issuing) {
    if (!c.cname) fail(once ? "Enter the customer’s name." : "Choose a client before issuing.");
    if (!lines.length) fail("Add at least one item.");
  }
  const date = isoDate(body.date, todayISO());
  const terms = Math.max(0, Math.round(num(body.terms)));
  return {
    client_id, once, ...c, date,
    due: isoDate(body.due, addDays(date, terms)),
    terms,
    disc: Math.min(100, Math.max(0, num(body.disc))),
    tax: Math.max(0, num(body.tax)),
    ship: Math.max(0, round2(num(body.ship))),
    notes: str(body.notes, 2000),
    lines,
  };
}

async function handle(method: string, path: string, body: any): Promise<any> {
  const db = await getDb();
  const [res, id, sub] = path.split("/");

  if (res === "state" && method === "GET") return readAll();

  const state = await readAll();

  if (res === "settings" && method === "PUT") {
    const s: Settings = {
      name: str(body?.name, 120), email: str(body?.email, 200), phone: str(body?.phone, 80), addr: str(body?.addr, 400),
      cur: /^[A-Z]{3}$/.test(String(body?.cur)) ? body.cur : "NGN",
      tax: Math.max(0, num(body?.tax)), terms: Math.max(0, Math.round(num(body?.terms))),
      prefix: str(body?.prefix, 20), next: Math.max(1, Math.round(num(body?.next)) || 1), pay: str(body?.pay, 1000),
    };
    await db.doc("meta/biz").set(s);
    return s;
  }

  if (res === "clear-sample" && method === "POST") {
    for (const [col, rows] of [["invoices", state.invoices], ["products", state.products], ["clients", state.clients]] as const)
      for (const r of rows as any[]) if (r.sample) await db.doc(`${col}/${r.id}`).delete();
    return { ok: true };
  }

  if (res === "products") {
    const f = () => ({
      name: str(body.name, 120), variant: str(body.variant, 120), sku: str(body.sku, 60),
      price: round2(num(body.price)),
      cost: body.cost === null || body.cost === "" || body.cost === undefined ? null : round2(num(body.cost)),
      stock: num(body.stock), low: Math.max(0, num(body.low)),
    });
    if (method === "POST" && !id) {
      const v = f();
      if (!v.name) fail("Give the product a name.");
      const ref = db.collection("products").doc();
      await ref.set({ ...v, created: Date.now() });
      return { id: ref.id, ...v };
    }
    const old = state.products.find((p) => p.id === id) || fail("Product not found.");
    if (method === "PUT") {
      const v = f();
      if (!v.name) fail("Give the product a name.");
      await db.doc("products/" + id).set({ ...strip(old), ...v });
      return { ok: true };
    }
    if (method === "POST" && sub === "restock") {
      await db.doc("products/" + id).update({ stock: old.stock + num(body.qty) });
      return { ok: true };
    }
    if (method === "DELETE") { await db.doc("products/" + id).delete(); return { ok: true }; }
  }

  if (res === "clients") {
    const f = () => ({ name: str(body.name, 120), email: str(body.email, 200), phone: str(body.phone, 80), addr: str(body.addr, 400) });
    if (method === "POST" && !id) {
      const v = f();
      if (!v.name) fail("Give the client a name.");
      const ref = db.collection("clients").doc();
      await ref.set({ ...v, created: Date.now() });
      return { id: ref.id, ...v };
    }
    const old = state.clients.find((c) => c.id === id) || fail("Client not found.");
    if (method === "PUT") {
      const v = f();
      if (!v.name) fail("Give the client a name.");
      await db.doc("clients/" + id).set({ ...strip(old), ...v });
      return { ok: true };
    }
    if (method === "DELETE") {
      for (const inv of state.invoices.filter((v) => v.client_id === id))
        await db.doc("invoices/" + inv.id).set({ ...strip(inv), client_id: null, once: true });
      await db.doc("clients/" + id).delete();
      return { ok: true };
    }
  }

  if (res === "invoices") {
    const save = (inv: Invoice) => { const { id: _i, token: _t, ...rest } = inv as any; return db.doc("invoices/" + inv.id).set(rest); };
    if (method === "POST" && !id) {
      const issue = !!body.issue;
      const f = invoiceFields(state, body.invoice || {}, issue);
      const s = state.settings;
      const no = `${s.prefix}${s.next}`;
      if (state.invoices.some((v) => v.no === no)) fail(`Invoice number ${no} is already used. Raise “Next number” in Business details.`);
      const status: Status = issue ? "sent" : "draft";
      const ref = db.collection("invoices").doc();
      const inv: Invoice = { id: ref.id, token: ref.id, no, ...f, applied: stockTaken(f.lines, status), status, paid_on: "", created: Date.now() };
      await moveStock(state, {}, inv.applied);
      await save(inv);
      await db.doc("meta/biz").set({ ...s, next: s.next + 1 });
      return inv;
    }
    const old = state.invoices.find((v) => v.id === id) || fail("Invoice not found.");
    if (method === "PUT") {
      const status: Status = body.issue && old.status === "draft" ? "sent" : old.status;
      const f = invoiceFields(state, body.invoice || {}, status !== "draft");
      const inv: Invoice = { ...old, ...f, status, applied: stockTaken(f.lines, status) };
      await moveStock(state, old.applied, inv.applied);
      await save(inv);
      return inv;
    }
    if (method === "POST" && sub === "status") {
      const status: Status = body.status === "paid" ? "paid" : "sent";
      if (old.status === "draft" && (!old.cname || !old.lines.length)) fail("Add a client and at least one item before issuing.");
      const inv: Invoice = { ...old, status, paid_on: status === "paid" ? isoDate(body.date, todayISO()) : "", applied: stockTaken(old.lines, status) };
      await moveStock(state, old.applied, inv.applied);
      await save(inv);
      return inv;
    }
    if (method === "DELETE") {
      await moveStock(state, old.applied, {});
      await db.doc("invoices/" + id).delete();
      return { ok: true };
    }
  }
  fail("Not found.");
}

export async function api<T = any>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
  try {
    return (await handle(method, path, body)) as T;
  } catch (e: any) {
    if (e instanceof ApiError) throw e;
    if (e?.code === "quota_exceeded") throw new Error("Storage is full — delete some old records.");
    if (e?.code === "invalid_argument") throw new Error("You don’t have permission to change these records.");
    throw new Error(e?.message || "Could not save — try again.");
  }
}

/** Save a file for the viewer (the artifact can't open share links). */
export async function downloadFile(filename: string, html: string) {
  const dl = await window.claude?.use("downloads");
  if (!dl) throw new Error("Downloads aren’t available here — use Copy text instead.");
  try {
    await dl.save({ filename, data: new Blob([html], { type: "text/html" }) });
  } catch {
    await dl.save({ filename, data: html });
  }
}

/** Save a picture or other file for the viewer. */
export async function downloadBlob(filename: string, blob: Blob) {
  const dl = await window.claude?.use("downloads");
  if (!dl) throw new Error("Downloads aren’t available here.");
  await dl.save({ filename, data: blob });
}
