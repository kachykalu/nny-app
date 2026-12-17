import type { ReactNode } from "react";
import { Button, Grid } from "antd";
import { PlusOutlined } from "@ant-design/icons";

/** Phones (iPhone 15–18 are 390–440px wide) get card lists and a floating add button. */
export const useMobile = () => {
  const s = Grid.useBreakpoint();
  return !s.md;
};

export function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  const mobile = useMobile();
  // On phones it sits beside the page title, so it never covers a card.
  return (
    <Button type="primary" size="large" icon={<PlusOutlined />} onClick={onClick} className={mobile ? "add-m" : undefined}>
      {mobile ? label.replace(/^(Add|New) /, "").replace(/^./, (c) => c.toUpperCase()) : label}
    </Button>
  );
}

/** A tappable card row used in place of a table row on phones. */
export function RowCard({ onClick, children }: { onClick?: () => void; children: ReactNode }) {
  return (
    <div
      className={"row-card" + (onClick ? " tap" : "")}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={(e) => onClick && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onClick())}
    >
      {children}
    </div>
  );
}
