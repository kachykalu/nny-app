import type { ShownStatus } from "../shared/model";

export const STATUS: Record<ShownStatus, { label: string; color: string }> = {
  draft: { label: "Draft", color: "default" },
  sent: { label: "Shared", color: "processing" },
  overdue: { label: "Overdue", color: "error" },
  paid: { label: "Paid", color: "success" },
};
