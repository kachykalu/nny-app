import { useRef } from "react";
import { App, Button, Drawer, Grid, Popconfirm, Space, Tag } from "antd";
import { CheckOutlined, CopyOutlined, DeleteOutlined, DownloadOutlined, EditOutlined, LinkOutlined, PrinterOutlined, SendOutlined, WhatsAppOutlined } from "@ant-design/icons";
import { invoicePage } from "../../worker/invoicePage";
import { invoiceText, shownStatus, todayISO, waNumber, type Invoice } from "../../shared/model";
import { api, downloadFile } from "../api";

const ARTIFACT = import.meta.env.VITE_TARGET === "artifact";
import { useData } from "../store";
import { STATUS } from "../status";

export default function InvoiceDrawer({ invoice: v, onClose, onEdit }: { invoice: Invoice | null; onClose: () => void; onEdit: (v: Invoice) => void }) {
  const { data, rev, run } = useData();
  const { message } = App.useApp();
  const screens = Grid.useBreakpoint();
  const frame = useRef<HTMLIFrameElement>(null);

  const link = v && !ARTIFACT ? `${location.origin}/i/${v.token}` : "";
  const st = v ? shownStatus(v) : "draft";

  const fit = () => {
    const f = frame.current;
    try {
      if (f?.contentDocument) f.style.height = f.contentDocument.documentElement.scrollHeight + 2 + "px";
    } catch { /* ignore */ }
  };

  const setStatus = (status: "sent" | "paid", done: string) =>
    run(() => api("POST", `invoices/${v!.id}/status`, { status, date: todayISO() }), done);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      message.success("Link copied — paste it to your client");
    } catch {
      message.info(link, 8);
    }
  };

  const copyText = async () => {
    const t = invoiceText(v!, data!.settings);
    try {
      await navigator.clipboard.writeText(t);
      message.success("Invoice text copied — paste it into WhatsApp or email");
    } catch {
      message.error("Couldn’t copy here — use WhatsApp or Download instead");
    }
  };
  const download = async () => {
    try {
      await downloadFile(`Invoice ${v!.no.replace(/[^\w\- ]+/g, "")}.html`, invoicePage(v!, data!.settings, false));
      message.success("Saved — send the file to your client. It opens in any browser and prints to PDF.", 5);
    } catch (e: any) {
      message.error(e?.message || "Download was cancelled");
    }
  };

  const client = v?.client_id ? data?.clients.find((c) => c.id === v.client_id) : null;
  const wa = v && data ? `https://wa.me/${waNumber(client?.phone || v.cphone)}?text=${encodeURIComponent(invoiceText(v, data.settings, link))}` : "";

  return (
    <Drawer
      open={!!v}
      onClose={onClose}
      size={screens.md ? 760 : "100%"}
      destroyOnHidden
      title={v && <Space>{v.no}<Tag color={STATUS[st].color}>{STATUS[st].label}</Tag></Space>}
      footer={
        v && (
          <Space wrap>
            {v.status === "draft" ? (
              <Button type="primary" icon={<SendOutlined />} onClick={() => setStatus("sent", `${v.no} issued — stock updated`)}>Issue invoice</Button>
            ) : v.status === "paid" ? (
              <Button onClick={() => setStatus("sent", "Marked unpaid")}>Mark unpaid</Button>
            ) : (
              <Button type="primary" icon={<CheckOutlined />} onClick={() => setStatus("paid", `${v.no} marked paid`)}>Mark paid</Button>
            )}
            <Button icon={<WhatsAppOutlined />} href={wa} target="_blank" style={{ background: "#1f7a4d", borderColor: "#1f7a4d", color: "#fff" }}>WhatsApp</Button>
            {ARTIFACT ? (
              <>
                <Button icon={<DownloadOutlined />} onClick={download}>Download</Button>
                <Button icon={<CopyOutlined />} onClick={copyText}>Copy text</Button>
              </>
            ) : (
              <>
                <Button icon={<LinkOutlined />} onClick={copy}>Copy link</Button>
                <Button icon={<PrinterOutlined />} href={link} target="_blank">Open / PDF</Button>
              </>
            )}
            <Button icon={<EditOutlined />} onClick={() => onEdit(v)}>Edit</Button>
            <Popconfirm
              title={`Delete ${v.no}?`}
              description={v.status === "draft" ? "The draft will be removed." : "Its items go back into stock. This can’t be undone."}
              okText="Delete"
              okButtonProps={{ danger: true }}
              onConfirm={async () => { if (await run(() => api("DELETE", `invoices/${v.id}`), `Deleted ${v.no}`)) onClose(); }}
            >
              <Button danger type="text" icon={<DeleteOutlined />}>Delete</Button>
            </Popconfirm>
          </Space>
        )
      }
    >
      {v && (
        <>
          {v.status === "draft" && <p className="muted" style={{ marginTop: 0 }}>Drafts don’t take stock. Issue it when the order is confirmed.</p>}
          <iframe key={`${v.id}-${rev}`} ref={frame} className="inv-frame" {...(ARTIFACT ? { srcDoc: invoicePage(v, data!.settings, true) } : { src: `/i/${v.token}?embed=1` })} title={`Invoice ${v.no}`} onLoad={fit} style={{ height: 1000 }} />
        </>
      )}
    </Drawer>
  );
}
