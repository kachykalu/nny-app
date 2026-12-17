import { Invoice, Settings, longDate, money, num, shortDate, shownStatus, totals } from "../shared/model";

const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const rows = (xs: string[]) => xs.filter(Boolean).map((x) => `<div>${esc(x)}</div>`).join("");

const CSS = `
*{box-sizing:border-box}
body{margin:0;background:#eeece9;color:#141210;font:14px/1.5 Inter,system-ui,-apple-system,sans-serif}
body.embed{background:#fff}
.bar{max-width:800px;margin:20px auto 0;display:flex;gap:10px;justify-content:flex-end;padding:0 12px}
.bar button,.bar a{font:600 14px Inter,system-ui,sans-serif;min-height:44px;padding:0 18px;border-radius:8px;border:1px solid #141210;background:#141210;color:#fff;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}
.bar a{background:#fff;color:#141210}
main{max-width:800px;margin:16px auto 32px;background:#fff;box-shadow:0 2px 20px rgb(0 0 0/.08)}
body.embed main{margin:0;box-shadow:none;max-width:none}
.inv{padding:clamp(22px,6vw,64px) clamp(18px,6vw,72px)}
.i-top{display:flex;justify-content:space-between;gap:20px;align-items:flex-start;flex-wrap:wrap;margin-bottom:clamp(40px,9vw,96px)}
.logo{font:400 clamp(48px,9vw,68px)/.9 Anton,Impact,'Arial Narrow',sans-serif}
.i-from{text-align:right;font-size:13px;color:#555;line-height:1.65}.i-from b{color:#141210;font-weight:600}
.i-lab{color:#8a5320;font-size:12px;font-weight:600;letter-spacing:.12em;text-transform:uppercase}
.i-amt{font-size:clamp(40px,8.5vw,64px);font-weight:500;letter-spacing:-.025em;line-height:1.1;margin:10px 0 8px;overflow-wrap:anywhere}
.i-due{color:#666;font-size:15px}
.i-due.paid{color:#2f6b3a;font-weight:600}
.i-meta{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:20px;border-top:1px solid #e6e3df;border-bottom:1px solid #e6e3df;padding:28px 0;margin:48px 0}
.i-meta span{display:block;color:#666;margin-bottom:12px}.i-meta b{font-weight:600}.i-meta div div{white-space:pre-line}
table{width:100%;border-collapse:collapse;font-size:14px}
th{font-size:12px;color:#555;font-weight:500;text-align:left;padding:10px 0;border-bottom:1px solid #141210}
td{padding:16px 0;border-bottom:1px solid #e6e3df;vertical-align:top}
th.r,td.r{text-align:right;padding-left:14px;font-variant-numeric:tabular-nums;white-space:nowrap}
td b{font-weight:600}td small{display:block;color:#666;font-size:12px;margin-top:2px}
.i-tot{margin:20px 0 0 auto;width:min(100%,280px)}
.i-tot div{display:flex;justify-content:space-between;gap:12px;padding:5px 0;color:#555;font-variant-numeric:tabular-nums}
.i-tot .big{color:#141210;font-weight:700;font-size:16px;border-top:1px solid #141210;margin-top:10px;padding-top:14px}
.i-notes{margin-top:40px;white-space:pre-line;color:#444}
.i-foot{display:flex;justify-content:space-between;align-items:flex-end;gap:20px;flex-wrap:wrap;margin-top:clamp(56px,12vw,140px);font-size:12px;color:#555;line-height:1.7}
.i-foot b{color:#141210;display:block;margin-bottom:4px;font-weight:600}.pre{white-space:pre-line}
.ty{font:400 26px/1 Anton,Impact,'Arial Narrow',sans-serif;color:#8a5320;text-transform:uppercase;margin-left:auto}
.draft{background:#fff4e5;color:#8a5320;text-align:center;padding:8px;font-weight:600;font-size:13px}
@media(max-width:600px){.i-from{text-align:left;width:100%}.i-meta{margin:32px 0;grid-template-columns:1fr 1fr}.i-meta>div:first-child{grid-column:1/-1}th:nth-child(3),td:nth-child(3){display:none}.bar{margin-top:12px}main{margin-top:12px}}
@media print{body{background:#fff}.bar,.draft{display:none}main{margin:0;box-shadow:none;max-width:none}}
@page{margin:12mm}
`;

export function invoicePage(v: Invoice, s: Settings, embed: boolean) {
  const T = totals(v);
  const st = shownStatus(v);
  const m = (n: number) => esc(money(n, s.cur));
  const tr = (k: string, val: string, c = "") => `<div class="${c}"><span>${esc(k)}</span><span>${val}</span></div>`;
  const lines = v.lines
    .map(
      (l) =>
        `<tr><td><b>${esc(l.desc || "Item")}</b>${l.sub ? `<small>${esc(l.sub)}</small>` : ""}</td><td class="r">${esc(num(l.qty))}</td><td class="r">${m(num(l.price))}</td><td class="r">${m(num(l.qty) * num(l.price))}</td></tr>`,
    )
    .join("");
  const dueLine =
    st === "paid" ? `<div class="i-due paid">Paid ${esc(longDate(v.paid_on))} — thank you</div>` : `<div class="i-due">Due ${esc(longDate(v.due))}</div>`;

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Invoice ${esc(v.no)} — ${esc(s.name)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Anton&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>${CSS}</style></head><body class="${embed ? "embed" : ""}">
${embed ? "" : `<div class="bar"><button onclick="print()">Save as PDF / Print</button></div><p style="max-width:800px;margin:8px auto 0;padding:0 12px;color:#6b655e;font-size:13px;text-align:right">In the print window, choose “Save as PDF”, then send the file to your client.</p><div></div>`}
<main>${v.status === "draft" ? `<div class="draft">Draft — not yet issued</div>` : ""}<div class="inv">
<div class="i-top"><div class="logo">NNY.</div><div class="i-from"><b>${esc(s.name || "Bags by NY")}</b>${rows([s.addr, s.phone, s.email])}</div></div>
<div class="i-lab">Invoice ${esc(v.no)}</div>
<div class="i-amt">${m(T.total)}</div>
${dueLine}
<div class="i-meta"><div><span>Billed to</span><b>${esc(v.cname || "—")}</b>${rows([v.caddr, v.cphone, v.cemail])}</div><div><span>Issued</span>${esc(shortDate(v.date))}</div><div><span>Due</span>${esc(shortDate(v.due))}</div></div>
<div style="overflow-x:auto"><table><thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Price</th><th class="r">Amount</th></tr></thead><tbody>${lines}</tbody></table></div>
<div class="i-tot">${tr("Subtotal", m(T.sub))}${T.disc ? tr(`Discount (${num(v.disc)}%)`, "−" + m(T.disc)) : ""}${T.tax ? tr(`Tax (${num(v.tax)}%)`, m(T.tax)) : ""}${T.ship ? tr("Delivery", m(T.ship)) : ""}${tr(st === "paid" ? "Total paid" : "Total due", m(T.total), "big")}</div>
${v.notes ? `<div class="i-notes">${esc(v.notes)}</div>` : ""}
<div class="i-foot"><div>${s.pay ? `<b>Payment</b><div class="pre">${esc(s.pay)}</div><div>Ref ${esc(v.no)}</div>` : ""}</div><div class="ty">Thank you</div></div>
</div></main></body></html>`;
}

export function notFoundPage() {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Invoice not found</title><style>body{font:16px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#eeece9;color:#141210;text-align:center;padding:20px}</style></head><body><div><h1>Invoice not found</h1><p>This link may have been mistyped or the invoice was withdrawn.</p></div></body></html>`;
}
