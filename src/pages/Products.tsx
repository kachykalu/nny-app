import { useState } from "react";
import { Button, Card, Col, Form, Input, InputNumber, Modal, Popconfirm, Row, Space, Switch, Table, Tag } from "antd";
import { DeleteOutlined, EditOutlined, PlusOutlined } from "@ant-design/icons";
import { money, type Product } from "../../shared/model";
import { api } from "../api";
import { useData } from "../store";
import { thousands } from "../components/InvoiceEditor";

export default function Products() {
  const { data, run } = useData();
  const { products, settings } = data!;
  const cur = settings.cur;
  const [q, setQ] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [restock, setRestock] = useState<Product | null>(null);
  const [qty, setQty] = useState<number | null>(null);
  const [form] = Form.useForm();

  const low = products.filter((p) => p.stock <= p.low);
  const value = products.reduce((a, p) => a + Math.max(0, p.stock) * (p.cost ?? p.price), 0);
  const rows = products.filter(
    (p) => (!lowOnly || p.stock <= p.low) && (!q || `${p.name} ${p.variant} ${p.sku}`.toLowerCase().includes(q.toLowerCase())),
  );

  const openEdit = (p: Product | "new") => {
    setEditing(p);
    form.setFieldsValue(p === "new" ? { name: "", variant: "", sku: "", price: null, cost: null, stock: 0, low: 5 } : p);
  };

  const save = async () => {
    const v = await form.validateFields();
    const ok = await run(
      () => (editing === "new" ? api("POST", "products", v) : api("PUT", `products/${(editing as Product).id}`, v)),
      editing === "new" ? "Product added" : "Product saved",
    );
    if (ok) setEditing(null);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Products</h1>
          <p>
            {products.length} products · stock worth {money(value, cur)}
            {low.length > 0 && <> · <span style={{ color: "#c0392b" }}>{low.length} low on stock</span></>}
          </p>
        </div>
        <Button type="primary" size="large" icon={<PlusOutlined />} onClick={() => openEdit("new")}>Add product</Button>
      </div>

      <Card styles={{ body: { padding: 0 } }}>
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center", padding: 12 }}>
          <Input.Search allowClear placeholder="Search name, variant or SKU" style={{ maxWidth: 320 }} value={q} onChange={(e) => setQ(e.target.value)} />
          <label style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer" }}>
            <Switch checked={lowOnly} onChange={setLowOnly} /> Low stock only
          </label>
        </div>
        <Table<Product>
          rowKey="id"
          dataSource={rows}
          pagination={{ pageSize: 25, hideOnSinglePage: true }}
          scroll={{ x: 720 }}
          locale={{ emptyText: products.length ? "No products match." : "No products yet — add your first bag." }}
          columns={[
            { title: "Product", dataIndex: "name", sorter: (a, b) => a.name.localeCompare(b.name), render: (n, p) => <><b>{n}</b>{p.variant && <span className="muted"> · {p.variant}</span>}</> },
            { title: "SKU", dataIndex: "sku" },
            {
              title: "In stock",
              dataIndex: "stock",
              align: "right",
              sorter: (a, b) => a.stock - b.stock,
              render: (s, p) => (s <= p.low ? <Tag color="error">{s} · low</Tag> : <span className="num">{s}</span>),
            },
            { title: "Price", dataIndex: "price", align: "right", className: "num", render: (n) => money(n, cur), sorter: (a, b) => a.price - b.price },
            { title: "Cost", dataIndex: "cost", align: "right", className: "num", render: (n) => (n == null ? <span className="muted">—</span> : money(n, cur)) },
            {
              title: "",
              key: "a",
              align: "right",
              render: (_, p) => (
                <Space size={4}>
                  <Button size="small" onClick={() => { setRestock(p); setQty(null); }}>Restock</Button>
                  <Button size="small" type="text" icon={<EditOutlined />} aria-label="Edit" onClick={() => openEdit(p)} />
                  <Popconfirm title={`Delete ${p.name}?`} description="Past invoices keep their lines." okText="Delete" okButtonProps={{ danger: true }} onConfirm={() => run(() => api("DELETE", `products/${p.id}`), "Product deleted")}>
                    <Button size="small" type="text" danger icon={<DeleteOutlined />} aria-label="Delete" />
                  </Popconfirm>
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <Modal open={!!editing} title={editing === "new" ? "Add product" : "Edit product"} okText="Save" onOk={save} onCancel={() => setEditing(null)} destroyOnHidden forceRender>
        <Form form={form} layout="vertical" requiredMark={false}>
          <Form.Item label="Name" name="name" rules={[{ required: true, whitespace: true, message: "Give the product a name" }]}>
            <Input placeholder="NNY Duffel" />
          </Form.Item>
          <Row gutter={12}>
            <Col span={14}><Form.Item label="Variant (size, colour)" name="variant"><Input placeholder="Large · Black" /></Form.Item></Col>
            <Col span={10}><Form.Item label="SKU / code" name="sku"><Input placeholder="DUF-L-BLK" /></Form.Item></Col>
          </Row>
          <Row gutter={12}>
            <Col span={12}><Form.Item label="Sale price" name="price" rules={[{ required: true, message: "Enter a price" }]}><InputNumber min={0} style={{ width: "100%" }} {...thousands} /></Form.Item></Col>
            <Col span={12}><Form.Item label="Your cost (optional)" name="cost"><InputNumber min={0} style={{ width: "100%" }} {...thousands} /></Form.Item></Col>
          </Row>
          <Row gutter={12}>
            <Col span={12}><Form.Item label="In stock" name="stock"><InputNumber style={{ width: "100%" }} /></Form.Item></Col>
            <Col span={12}><Form.Item label="Warn at or below" name="low"><InputNumber min={0} style={{ width: "100%" }} /></Form.Item></Col>
          </Row>
        </Form>
      </Modal>

      <Modal
        open={!!restock}
        title={restock ? `Restock ${restock.name}${restock.variant ? ` · ${restock.variant}` : ""}` : ""}
        okText="Update stock"
        okButtonProps={{ disabled: !qty }}
        onOk={async () => { if (await run(() => api("POST", `products/${restock!.id}/restock`, { qty }), `${restock!.name}: ${restock!.stock + (qty || 0)} in stock`)) setRestock(null); }}
        onCancel={() => setRestock(null)}
        destroyOnHidden
      >
        <p>Currently <b>{restock?.stock}</b> in stock.</p>
        <InputNumber autoFocus value={qty} onChange={setQty} style={{ width: "100%" }} placeholder="How many came in? (use − to remove)" size="large" />
      </Modal>
    </div>
  );
}
