import { useEffect, useMemo, useState } from "react";
import { Alert, Button, Col, DatePicker, Divider, Drawer, Form, Grid, Input, InputNumber, Row, Select, Space } from "antd";
import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import dayjs, { type Dayjs } from "dayjs";
import { money, num, totals, type Invoice, type InvoiceInput, type Line } from "../../shared/model";
import { api } from "../api";
import { useData } from "../store";
import { useMobile } from "../mobile";

const ONCE = "__once";
const blankLine = (): Line => ({ pid: "", desc: "", sub: "", qty: 1, price: 0 });

type FormValues = {
  client: string | undefined;
  cname?: string;
  cphone?: string;
  caddr?: string;
  date: Dayjs;
  terms: number;
  due: Dayjs;
  lines: Line[];
  disc: number;
  tax: number;
  ship: number;
  notes: string;
};

export const thousands = {
  formatter: (v: string | number | undefined) => {
    const [i, d] = String(v ?? "").split(".");
    return i.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (d !== undefined ? "." + d : "");
  },
  parser: (v: string | undefined) => (v || "").replace(/,/g, "") as unknown as number,
};

export default function InvoiceEditor({
  open,
  invoice,
  onClose,
  onSaved,
}: {
  open: boolean;
  invoice: Invoice | null;
  onClose: () => void;
  onSaved: (v: Invoice) => void;
}) {
  const { data, reload } = useData();
  const { products, clients, settings } = data!;
  const [form] = Form.useForm<FormValues>();
  const [saving, setSaving] = useState<"" | "draft" | "issue" | "save">("");
  const [err, setErr] = useState("");
  const screens = Grid.useBreakpoint();
  const mobile = useMobile();

  useEffect(() => {
    if (!open) return;
    setErr("");
    const v = invoice;
    const today = dayjs();
    form.setFieldsValue(
      v
        ? {
            client: v.once ? ONCE : v.client_id || undefined,
            cname: v.once ? v.cname : "",
            cphone: v.once ? v.cphone : "",
            caddr: v.once ? v.caddr : "",
            date: dayjs(v.date),
            terms: v.terms,
            due: dayjs(v.due),
            lines: v.lines.length ? v.lines.map((l) => ({ ...l })) : [blankLine()],
            disc: v.disc,
            tax: v.tax,
            ship: v.ship,
            notes: v.notes,
          }
        : {
            client: undefined,
            cname: "",
            cphone: "",
            caddr: "",
            date: today,
            terms: settings.terms,
            due: today.add(settings.terms, "day"),
            lines: [blankLine()],
            disc: 0,
            tax: settings.tax,
            ship: 0,
            notes: "",
          },
    );
  }, [open, invoice, form, settings]);

  const values = Form.useWatch([], form) as FormValues | undefined;
  const T = useMemo(() => totals({ lines: values?.lines || [], disc: num(values?.disc), tax: num(values?.tax), ship: num(values?.ship) }), [values]);
  const once = values?.client === ONCE;
  const m = (n: number) => money(n, settings.cur);

  const productOptions = products.map((p) => ({ value: p.id, label: p.name + (p.variant ? ` · ${p.variant}` : ""), stock: p.stock }));
  const clientOptions = [
    { value: ONCE, label: "One-time customer (not saved to clients)" },
    ...clients.map((c) => ({ value: c.id, label: c.name })),
  ];

  const onValuesChange = (changed: Partial<FormValues>, all: FormValues) => {
    if ("date" in changed || "terms" in changed) {
      if (all.date) form.setFieldValue("due", all.date.add(num(all.terms), "day"));
    }
  };

  const pickProduct = (i: number, pid: string | undefined) => {
    const p = products.find((x) => x.id === pid);
    const lines = [...form.getFieldValue("lines")];
    lines[i] = p
      ? { ...lines[i], pid: p.id, desc: p.name, sub: [p.variant, p.sku].filter(Boolean).join(" · "), price: p.price }
      : { ...lines[i], pid: "", sub: "" };
    form.setFieldValue("lines", lines);
  };

  /** Stock left for a line, counting what this invoice already took. */
  const available = (pid: string) => {
    const p = products.find((x) => x.id === pid);
    if (!p) return null;
    return p.stock + num(invoice?.applied?.[pid]);
  };

  const save = async (mode: "draft" | "issue" | "save") => {
    const v = form.getFieldsValue(true) as FormValues;
    const body: InvoiceInput = {
      client_id: v.client && v.client !== ONCE ? v.client : null,
      once: v.client === ONCE,
      cname: v.cname,
      cphone: v.cphone,
      caddr: v.caddr,
      date: (v.date || dayjs()).format("YYYY-MM-DD"),
      due: (v.due || v.date || dayjs()).format("YYYY-MM-DD"),
      terms: num(v.terms),
      disc: num(v.disc),
      tax: num(v.tax),
      ship: num(v.ship),
      notes: v.notes || "",
      lines: (v.lines || []).map((l) => ({ pid: l.pid || "", desc: l.desc || "", sub: l.sub || "", qty: num(l.qty), price: num(l.price) })),
    };
    setSaving(mode);
    setErr("");
    try {
      const saved = invoice
        ? await api<Invoice>("PUT", `invoices/${invoice.id}`, { invoice: body, issue: mode === "issue" })
        : await api<Invoice>("POST", "invoices", { invoice: body, issue: mode === "issue" });
      await reload();
      onSaved(saved);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setSaving("");
    }
  };

  const issued = invoice && invoice.status !== "draft";

  return (
    <Drawer
      open={open}
      onClose={onClose}
      size={screens.lg ? 920 : "100%"}
      destroyOnHidden
      title={invoice ? `Edit ${invoice.no}` : "New invoice"}
      footer={
        <div className="editor-actions">
          <Button className="hide-m" onClick={onClose}>Cancel</Button>
          {issued ? (
            <Button type="primary" loading={saving === "save"} onClick={() => save("save")}>Save changes</Button>
          ) : (
            <>
              <Button loading={saving === "draft"} onClick={() => save("draft")}>Save draft</Button>
              <Button type="primary" loading={saving === "issue"} onClick={() => save("issue")}>Issue invoice</Button>
            </>
          )}
        </div>
      }
    >
      <Form form={form} layout="vertical" onValuesChange={onValuesChange} requiredMark={false}>
        <Row gutter={12}>
          <Col xs={24} md={12}>
            <Form.Item label="Client" name="client">
              <Select showSearch={{ optionFilterProp: "label" }} placeholder="Choose a client…" options={clientOptions} size="large" />
            </Form.Item>
          </Col>
          <Col xs={12} md={4}>
            <Form.Item label="Invoice date" name="date">
              <DatePicker format="D MMM YYYY" allowClear={false} style={{ width: "100%" }} size="large" />
            </Form.Item>
          </Col>
          <Col xs={12} md={4}>
            <Form.Item label="Due in" name="terms">
              <InputNumber min={0} suffix="days" style={{ width: "100%" }} size="large" />
            </Form.Item>
          </Col>
          <Col xs={24} md={4}>
            <Form.Item label="Due date" name="due">
              <DatePicker format="D MMM YYYY" allowClear={false} style={{ width: "100%" }} size="large" />
            </Form.Item>
          </Col>
        </Row>

        {once && (
          <Row gutter={12}>
            <Col xs={24} md={8}><Form.Item label="Customer name" name="cname"><Input size="large" autoFocus /></Form.Item></Col>
            <Col xs={24} md={8}><Form.Item label="Phone / WhatsApp" name="cphone"><Input size="large" inputMode="tel" /></Form.Item></Col>
            <Col xs={24} md={8}><Form.Item label="Delivery address (optional)" name="caddr"><Input size="large" /></Form.Item></Col>
          </Row>
        )}

        <Divider titlePlacement="start" plain>Items</Divider>
        <div className="line-row line-head muted" style={{ fontSize: 13, marginBottom: 4 }}>
          <span>Product</span><span>Description</span><span>Qty</span><span>Unit price</span><span style={{ textAlign: "right" }}>Amount</span><span />
        </div>
        <Form.List name="lines">
          {(fields, { add, remove }) => (
            <Space orientation="vertical" style={{ width: "100%" }} size={8}>
              {fields.map((f, i) => {
                const l: Line | undefined = values?.lines?.[i];
                const avail = l?.pid ? available(l.pid) : null;
                return (
                  <div key={f.key}>
                    <div className="line-row">
                      <Form.Item name={[f.name, "pid"]} noStyle getValueProps={(v) => ({ value: v || undefined })}>
                        <Select
                          className="pid"
                          showSearch={{ optionFilterProp: "label" }}
                          allowClear
                          placeholder="Custom item"
                          options={productOptions}
                          onChange={(pid) => pickProduct(i, pid)}
                          aria-label="Product"
                        />
                      </Form.Item>
                      <Form.Item name={[f.name, "desc"]} noStyle>
                        <Input className="desc" placeholder="Description" aria-label="Description" />
                      </Form.Item>
                      <Form.Item name={[f.name, "qty"]} noStyle>
                        <InputNumber min={0} style={{ width: "100%" }} aria-label="Quantity" prefix={mobile ? <span className="muted">Qty</span> : undefined} inputMode="decimal" />
                      </Form.Item>
                      <Form.Item name={[f.name, "price"]} noStyle>
                        <InputNumber min={0} style={{ width: "100%" }} {...thousands} aria-label="Unit price" prefix={mobile ? <span className="muted">₦</span> : undefined} inputMode="decimal" />
                      </Form.Item>
                      <div className="amt">{m(num(l?.qty) * num(l?.price))}</div>
                      <Button type="text" icon={<DeleteOutlined />} aria-label="Remove item" onClick={() => (fields.length > 1 ? remove(f.name) : form.setFieldValue("lines", [blankLine()]))} />
                    </div>
                    {l?.sub && <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>{l.sub}</div>}
                    {avail !== null && num(l?.qty) > avail && (
                      <div style={{ color: "#c0392b", fontSize: 12, marginTop: 2 }}>Only {avail} in stock — stock will go negative.</div>
                    )}
                  </div>
                );
              })}
              <Button icon={<PlusOutlined />} onClick={() => add(blankLine())}>Add item</Button>
            </Space>
          )}
        </Form.List>

        <Divider />
        <Row gutter={12}>
          <Col xs={8} md={4}><Form.Item label="Discount" name="disc"><InputNumber min={0} max={100} suffix="%" style={{ width: "100%" }} /></Form.Item></Col>
          <Col xs={8} md={4}><Form.Item label="Tax" name="tax"><InputNumber min={0} suffix="%" style={{ width: "100%" }} /></Form.Item></Col>
          <Col xs={8} md={6}><Form.Item label="Delivery fee" name="ship"><InputNumber min={0} style={{ width: "100%" }} {...thousands} /></Form.Item></Col>
          <Col xs={24} md={10}>
            <div className="totals">
              <div><span>Subtotal</span><span>{m(T.sub)}</span></div>
              {T.disc > 0 && <div><span>Discount</span><span>−{m(T.disc)}</span></div>}
              {T.tax > 0 && <div><span>Tax</span><span>{m(T.tax)}</span></div>}
              {T.ship > 0 && <div><span>Delivery</span><span>{m(T.ship)}</span></div>}
              <div className="big"><span>Total</span><span>{m(T.total)}</span></div>
            </div>
          </Col>
        </Row>
        <Form.Item label="Notes to client (optional)" name="notes">
          <Input.TextArea autoSize={{ minRows: 2, maxRows: 6 }} placeholder="e.g. Bulk order — thank you for trusting us!" />
        </Form.Item>
        {err && <Alert type="error" showIcon title={err} />}
      </Form>
    </Drawer>
  );
}
