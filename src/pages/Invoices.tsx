import { useMemo, useState } from "react";
import { Button, Card, Col, Empty, Input, Row, Segmented, Statistic, Table, Tag } from "antd";
import { money, shortDate, shownStatus, todayISO, totals, type Invoice, type ShownStatus } from "../../shared/model";
import { useData } from "../store";
import InvoiceEditor from "../components/InvoiceEditor";
import InvoiceDrawer from "../components/InvoiceDrawer";
import { STATUS } from "../status";
import { AddButton, RowCard, useMobile } from "../mobile";

export default function Invoices() {
  const { data } = useData();
  const { invoices, products, settings } = data!;
  const cur = settings.cur;
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | ShownStatus>("all");
  const [viewId, setViewId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Invoice | "new" | null>(null);

  const today = todayISO();
  const stats = useMemo(() => {
    let out = 0, overdue = 0, overdueN = 0, paid = 0;
    const month = today.slice(0, 7);
    for (const v of invoices) {
      const s = shownStatus(v, today), t = totals(v).total;
      if (s === "sent" || s === "overdue") out += t;
      if (s === "overdue") { overdue += t; overdueN++; }
      if (s === "paid" && v.paid_on.slice(0, 7) === month) paid += t;
    }
    const low = products.filter((p) => p.stock <= p.low).length;
    return { out, overdue, overdueN, paid, low };
  }, [invoices, products, today]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: invoices.length, draft: 0, sent: 0, overdue: 0, paid: 0 };
    invoices.forEach((v) => c[shownStatus(v, today)]++);
    return c;
  }, [invoices, today]);

  const rows = invoices.filter(
    (v) => (filter === "all" || shownStatus(v, today) === filter) && (!q || `${v.no} ${v.cname}`.toLowerCase().includes(q.toLowerCase())),
  );
  const viewing = invoices.find((v) => v.id === viewId) || null;
  const mobile = useMobile();

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Invoices</h1>
          <p>{settings.name || "Your business"} · Lagos</p>
        </div>
        <AddButton label="New invoice" onClick={() => setEditing("new")} />
      </div>

      <Row gutter={[12, 12]} style={{ marginBottom: 20 }}>
        <Col xs={12} md={6}><Card><Statistic title="Outstanding" value={money(stats.out, cur)} /></Card></Col>
        <Col xs={12} md={6}>
          <Card>
            <Statistic title={`${stats.overdueN} overdue`} value={money(stats.overdue, cur)} styles={{ content: { color: stats.overdueN ? "#c0392b" : undefined } }} />
          </Card>
        </Col>
        <Col xs={12} md={6}><Card><Statistic title="Paid this month" value={money(stats.paid, cur)} /></Card></Col>
        <Col xs={12} md={6}>
          <Card onClick={() => (location.hash = "products")} style={{ cursor: "pointer" }}>
            <Statistic title="Products low on stock" value={stats.low} styles={{ content: { color: stats.low ? "#c0392b" : undefined } }} />
          </Card>
        </Col>
      </Row>

      <Card styles={{ body: { padding: 0 } }}>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", padding: 12 }}>
          <Input.Search allowClear placeholder="Search invoice number or client" style={{ maxWidth: 320 }} value={q} onChange={(e) => setQ(e.target.value)} />
          <div style={{ overflowX: "auto", maxWidth: "100%" }}>
            <Segmented
              value={filter}
              onChange={(v) => setFilter(v as any)}
              options={(["all", "draft", "sent", "overdue", "paid"] as const).map((k) => ({
                value: k,
                label: `${k === "all" ? "All" : STATUS[k].label} ${counts[k]}`,
              }))}
            />
          </div>
        </div>
        {mobile ? (
          <div className="cards">
            {rows.length === 0 && (
              <div className="muted" style={{ padding: 24, textAlign: "center" }}>
                {invoices.length ? "No invoices match." : products.length ? "No invoices yet. Tap + to create one." : "Add your bags under Products, then create an invoice."}
              </div>
            )}
            {rows.map((v) => {
              const s = STATUS[shownStatus(v, today)];
              return (
                <RowCard key={v.id} onClick={() => setViewId(v.id)}>
                  <div className="rc-top">
                    <b>{v.cname || "No client yet"}</b>
                    <b className="num">{money(totals(v).total, cur)}</b>
                  </div>
                  <div className="rc-sub">
                    <span>{v.no}{v.once ? " · one-time" : ""} · due {shortDate(v.due)}</span>
                    <Tag color={s.color} style={{ marginInlineEnd: 0 }}>{s.label}</Tag>
                  </div>
                </RowCard>
              );
            })}
          </div>
        ) : (
        <Table<Invoice>
          className="clickable-rows"
          rowKey="id"
          dataSource={rows}
          pagination={{ pageSize: 20, hideOnSinglePage: true }}
          scroll={{ x: 640 }}
          onRow={(v) => ({ onClick: () => setViewId(v.id) })}
          locale={{
            emptyText: invoices.length ? (
              "No invoices match."
            ) : (
              <Empty description={products.length ? "No invoices yet" : "Add your bags under Products, then create an invoice."}>
                <Button type="primary" onClick={() => (products.length ? setEditing("new") : (location.hash = "products"))}>
                  {products.length ? "New invoice" : "Add products"}
                </Button>
              </Empty>
            ),
          }}
          columns={[
            { title: "Invoice", dataIndex: "no", render: (no, v) => <><b>{no}</b>{v.once && <Tag style={{ marginInlineStart: 8 }}>one-time</Tag>}</> },
            { title: "Client", dataIndex: "cname", render: (c) => c || <span className="muted">—</span> },
            { title: "Issued", dataIndex: "date", render: shortDate, sorter: (a, b) => a.date.localeCompare(b.date) },
            { title: "Due", dataIndex: "due", render: shortDate, sorter: (a, b) => a.due.localeCompare(b.due) },
            { title: "Status", key: "s", render: (_, v) => { const s = STATUS[shownStatus(v, today)]; return <Tag color={s.color}>{s.label}</Tag>; } },
            { title: "Total", key: "t", align: "right", className: "num", render: (_, v) => <b>{money(totals(v).total, cur)}</b>, sorter: (a, b) => totals(a).total - totals(b).total },
          ]}
        />
        )}
      </Card>

      <InvoiceDrawer invoice={viewing} onClose={() => setViewId(null)} onEdit={(v) => setEditing(v)} />
      <InvoiceEditor
        open={!!editing}
        invoice={editing === "new" ? null : editing}
        onClose={() => setEditing(null)}
        onSaved={(v) => { setEditing(null); setViewId(v.id); }}
      />
    </div>
  );
}
