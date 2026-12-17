// Types and money/date logic shared by the browser app and the Worker.

export type Settings = {
  name: string;
  email: string;
  phone: string;
  addr: string;
  cur: string;
  tax: number;
  terms: number;
  prefix: string;
  next: number;
  pay: string;
};

export const DEFAULT_SETTINGS: Settings = {
  name: "",
  email: "",
  phone: "",
  addr: "",
  cur: "NGN",
  tax: 0,
  terms: 7,
  prefix: "NNY-",
  next: 1001,
  pay: "",
};

export type Product = {
  id: string;
  name: string;
  variant: string;
  sku: string;
  price: number;
  cost: number | null;
  stock: number;
  low: number;
  created: number;
};

export type Client = {
  id: string;
  name: string;
  email: string;
  phone: string;
  addr: string;
  created: number;
};

export type Line = {
  pid: string; // product id, or "" for a custom item
  desc: string;
  sub: string; // variant · SKU, printed small under the item
  qty: number;
  price: number;
};

export type Status = "draft" | "sent" | "paid";
export type ShownStatus = Status | "overdue";

export type Invoice = {
  id: string;
  no: string;
  token: string;
  client_id: string | null;
  once: boolean;
  cname: string;
  cphone: string;
  cemail: string;
  caddr: string;
  date: string; // YYYY-MM-DD
  due: string;
  terms: number;
  disc: number; // percent
  tax: number; // percent
  ship: number; // delivery fee
  notes: string;
  lines: Line[];
  applied: Record<string, number>; // stock taken out by this invoice, per product
  status: Status;
  paid_on: string;
  created: number;
};

/** What the app sends when it creates or edits an invoice. */
export type InvoiceInput = {
  client_id: string | null; // null with once = true for a one-time customer
  once: boolean;
  cname?: string;
  cphone?: string;
  caddr?: string;
  date: string;
  due: string;
  terms: number;
  disc: number;
  tax: number;
  ship: number;
  notes: string;
  lines: Line[];
};

export const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
};

export function totals(v: Pick<Invoice, "lines" | "disc" | "tax" | "ship">) {
  const sub = (v.lines || []).reduce((a, l) => a + num(l.qty) * num(l.price), 0);
  const disc = (sub * num(v.disc)) / 100;
  const tax = ((sub - disc) * num(v.tax)) / 100;
  const ship = num(v.ship);
  return { sub, disc, tax, ship, total: round2(sub - disc + tax + ship) };
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

/** Stock an invoice takes out of inventory. Drafts take none. */
export function stockTaken(lines: Line[], status: Status): Record<string, number> {
  const m: Record<string, number> = {};
  if (status === "draft") return m;
  for (const l of lines) if (l.pid) m[l.pid] = (m[l.pid] || 0) + num(l.qty);
  return m;
}

export function todayISO(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function parseISO(s: string) {
  const [y, m, d] = String(s || "").split("-").map(Number);
  return new Date(y || 2000, (m || 1) - 1, d || 1);
}

export function addDays(s: string, n: number) {
  const d = parseISO(s);
  d.setDate(d.getDate() + Math.round(num(n)));
  return todayISO(d);
}

export function shownStatus(v: Pick<Invoice, "status" | "due">, today = todayISO()): ShownStatus {
  if (v.status === "sent" && v.due && v.due < today) return "overdue";
  return v.status;
}

export function money(n: number, cur = "NGN") {
  try {
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: cur || "NGN", currencyDisplay: "narrowSymbol" }).format(n || 0);
  } catch {
    return (n || 0).toFixed(2);
  }
}

export const shortDate = (s: string) =>
  s ? parseISO(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
export const longDate = (s: string) =>
  s ? parseISO(s).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";

/** WhatsApp number in international form; Nigerian 0XXXXXXXXXX becomes 234XXXXXXXXXX. */
export function waNumber(phone: string) {
  let p = String(phone || "").replace(/\D/g, "");
  if (/^0\d{10}$/.test(p)) p = "234" + p.slice(1);
  return p.length >= 10 ? p : "";
}

/** Plain-text version for WhatsApp or email. */
export function invoiceText(v: Invoice, s: Settings, link?: string) {
  const T = totals(v);
  const m = (n: number) => money(n, s.cur);
  return [
    `Invoice ${v.no} from ${s.name || "us"}`,
    `Issued ${shortDate(v.date)} · Due ${shortDate(v.due)}`,
    `Bill to: ${v.cname}`,
    "",
    ...v.lines.map((l) => `• ${l.desc || "Item"}${l.sub ? ` (${l.sub})` : ""} — ${num(l.qty)} × ${m(num(l.price))} = ${m(num(l.qty) * num(l.price))}`),
    "",
    `Subtotal: ${m(T.sub)}`,
    T.disc ? `Discount (${num(v.disc)}%): −${m(T.disc)}` : "",
    T.tax ? `Tax (${num(v.tax)}%): ${m(T.tax)}` : "",
    T.ship ? `Delivery: ${m(T.ship)}` : "",
    `Total due: ${m(T.total)}`,
    v.notes ? `\n${v.notes}` : "",
    s.pay ? `\nHow to pay:\n${s.pay}\nRef ${v.no}` : "",
    link ? `\nView or download: ${link}` : "",
  ]
    .filter((x) => x !== "")
    .join("\n");
}
