import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App as AntApp, ConfigProvider } from "antd";
import enGB from "antd/locale/en_GB";
import dayjs from "dayjs";
import "dayjs/locale/en-gb";
import { DataProvider } from "./store";
import Shell from "./Shell";
import "./style.css";

dayjs.locale("en-gb");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ConfigProvider
      locale={enGB}
      theme={{
        token: {
          colorPrimary: "#a95b22",
          colorLink: "#8a5320",
          colorBgLayout: "#f1eee9",
          colorText: "#141210",
          fontFamily: "Inter, system-ui, -apple-system, sans-serif",
          borderRadius: 8,
        },
        components: {
          Layout: { headerBg: "#141210", headerHeight: 64, headerPadding: "0 20px" },
          Menu: { darkItemBg: "#141210", darkItemSelectedBg: "#141210", darkItemSelectedColor: "#e0a46d", darkItemColor: "#bdb6ae" },
          Table: { headerBg: "#faf8f5" },
        },
      }}
    >
      <AntApp>
        <DataProvider>
          <Shell />
        </DataProvider>
      </AntApp>
    </ConfigProvider>
  </StrictMode>,
);
