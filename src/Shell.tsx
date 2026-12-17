import { useEffect, useState } from "react";
import { Alert, Button, Layout, Popconfirm, Result, Spin, Tabs } from "antd";
import { api } from "./api";
import { useData } from "./store";
import Invoices from "./pages/Invoices";
import Products from "./pages/Products";
import Clients from "./pages/Clients";
import Business from "./pages/Business";

const PAGES = [
  { key: "invoices", label: "Invoices" },
  { key: "products", label: "Products" },
  { key: "clients", label: "Clients" },
  { key: "business", label: "Business" },
];

const fromHash = () => {
  const h = location.hash.slice(1);
  return PAGES.some((p) => p.key === h) ? h : "invoices";
};

export default function Shell() {
  const { data, error, reload, run } = useData();
  const hasSample = !!data && [...data.products, ...data.clients, ...data.invoices].some((x: any) => x.sample);
  const [page, setPage] = useState(fromHash);

  useEffect(() => {
    const on = () => setPage(fromHash());
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);

  return (
    <Layout style={{ minHeight: "100vh" }}>
      <div style={{ position: "sticky", top: 0, zIndex: 10 }}>
        <Layout.Header style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <a href="#invoices" className="logo" aria-label="Home">NNY.</a>
          <span style={{ color: "#efebe6", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {data?.settings.name || "Bags by NY"}
          </span>
        </Layout.Header>
        <div className="nav">
          <Tabs activeKey={page} items={PAGES} onChange={(k) => (location.hash = k)} tabBarStyle={{ margin: 0 }} />
        </div>
      </div>
      <Layout.Content>
        {error && data && (
          <Alert type="warning" showIcon banner title={error} action={<Button size="small" onClick={reload}>Retry</Button>} />
        )}
        {hasSample && (
          <Alert
            type="info"
            banner
            title="Some records are sample data, to show how the app works."
            action={
              <Popconfirm title="Remove all sample data?" description="Your own records stay." okText="Remove" onConfirm={() => run(() => api("POST", "clear-sample"), "Sample data removed")}>
                <Button size="small">Remove samples</Button>
              </Popconfirm>
            }
          />
        )}
        {!data ? (
          error ? (
            <Result status="warning" title="Couldn’t load your records" subTitle={error} extra={<Button type="primary" onClick={() => location.reload()}>Reload</Button>} />
          ) : (
            <div style={{ display: "grid", placeItems: "center", padding: 80 }}>
              <Spin size="large" />
            </div>
          )
        ) : page === "products" ? (
          <Products />
        ) : page === "clients" ? (
          <Clients />
        ) : page === "business" ? (
          <Business />
        ) : (
          <Invoices />
        )}
      </Layout.Content>
    </Layout>
  );
}
