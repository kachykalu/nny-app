import { useState } from "react";
import { Button, Card, Form, Input, Modal, Popconfirm, Space, Table } from "antd";
import { DeleteOutlined, EditOutlined, PlusOutlined, WhatsAppOutlined } from "@ant-design/icons";
import { money, shownStatus, totals, waNumber, type Client } from "../../shared/model";
import { api } from "../api";
import { useData } from "../store";

export default function Clients() {
  const { data, run } = useData();
  const { clients, invoices, settings } = data!;
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Client | "new" | null>(null);
  const [form] = Form.useForm();

  const stats = (id: string) => {
    const mine = invoices.filter((v) => v.client_id === id);
    const owed = mine.filter((v) => ["sent", "overdue"].includes(shownStatus(v))).reduce((a, v) => a + totals(v).total, 0);
    return { count: mine.length, owed };
  };
  const rows = clients.filter((c) => !q || `${c.name} ${c.phone} ${c.email}`.toLowerCase().includes(q.toLowerCase()));

  const openEdit = (c: Client | "new") => {
    setEditing(c);
    form.setFieldsValue(c === "new" ? { name: "", phone: "", email: "", addr: "" } : c);
  };
  const save = async () => {
    const v = await form.validateFields();
    const ok = await run(
      () => (editing === "new" ? api("POST", "clients", v) : api("PUT", `clients/${(editing as Client).id}`, v)),
      editing === "new" ? "Client added" : "Client saved",
    );
    if (ok) setEditing(null);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Clients</h1>
          <p>Repeat customers and stockists. One-time buyers can go straight on an invoice.</p>
        </div>
        <Button type="primary" size="large" icon={<PlusOutlined />} onClick={() => openEdit("new")}>Add client</Button>
      </div>
      <Card styles={{ body: { padding: 0 } }}>
        <div style={{ padding: 12 }}>
          <Input.Search allowClear placeholder="Search clients" style={{ maxWidth: 320 }} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Table<Client>
          rowKey="id"
          dataSource={rows}
          pagination={{ pageSize: 25, hideOnSinglePage: true }}
          scroll={{ x: 640 }}
          locale={{ emptyText: clients.length ? "No clients match." : "No clients yet." }}
          columns={[
            { title: "Client", dataIndex: "name", render: (n) => <b>{n}</b>, sorter: (a, b) => a.name.localeCompare(b.name) },
            {
              title: "Phone",
              dataIndex: "phone",
              render: (p) =>
                p ? (
                  <Space size={6}>
                    {p}
                    {waNumber(p) && <a href={`https://wa.me/${waNumber(p)}`} target="_blank" rel="noreferrer" aria-label="WhatsApp"><WhatsAppOutlined style={{ color: "#1f7a4d" }} /></a>}
                  </Space>
                ) : null,
            },
            { title: "Email", dataIndex: "email" },
            { title: "Invoices", key: "n", align: "right", render: (_, c) => stats(c.id).count },
            {
              title: "Owes you",
              key: "o",
              align: "right",
              className: "num",
              render: (_, c) => { const o = stats(c.id).owed; return o ? <b style={{ color: "#c0392b" }}>{money(o, settings.cur)}</b> : <span className="muted">—</span>; },
              sorter: (a, b) => stats(a.id).owed - stats(b.id).owed,
            },
            {
              title: "",
              key: "a",
              align: "right",
              render: (_, c) => (
                <Space size={4}>
                  <Button size="small" type="text" icon={<EditOutlined />} aria-label="Edit" onClick={() => openEdit(c)} />
                  <Popconfirm title={`Delete ${c.name}?`} description="Their invoices keep their name and address." okText="Delete" okButtonProps={{ danger: true }} onConfirm={() => run(() => api("DELETE", `clients/${c.id}`), "Client deleted")}>
                    <Button size="small" type="text" danger icon={<DeleteOutlined />} aria-label="Delete" />
                  </Popconfirm>
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <Modal open={!!editing} title={editing === "new" ? "Add client" : "Edit client"} okText="Save" onOk={save} onCancel={() => setEditing(null)} destroyOnHidden forceRender>
        <Form form={form} layout="vertical" requiredMark={false}>
          <Form.Item label="Name or business" name="name" rules={[{ required: true, whitespace: true, message: "Give the client a name" }]}><Input /></Form.Item>
          <Form.Item label="Phone / WhatsApp" name="phone"><Input inputMode="tel" placeholder="0803 000 0000" /></Form.Item>
          <Form.Item label="Email" name="email"><Input type="email" /></Form.Item>
          <Form.Item label="Address" name="addr"><Input.TextArea autoSize={{ minRows: 2 }} /></Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
