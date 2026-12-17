import type { Client, Invoice, Product, Settings } from "../shared/model";

export type AppState = { settings: Settings; products: Product[]; clients: Client[]; invoices: Invoice[] };

export async function api<T = any>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch("/api/" + path, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? {} : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Can’t reach the server. Check your connection and try again.");
  }
  const type = res.headers.get("content-type") || "";
  if (!type.includes("application/json")) {
    // Cloudflare Access answers with its sign-in page once a session expires.
    throw new Error("Your sign-in has expired. Reload the page to sign in again.");
  }
  const data: any = await res.json();
  if (!res.ok) throw new Error(data?.error || "Something went wrong.");
  return data as T;
}

/** Only the Claude artifact build saves files this way; the hosted site uses share links. */
export async function downloadFile(_filename: string, _html: string): Promise<void> {
  throw new Error("Use Open / PDF instead.");
}

export async function downloadBlob(_filename: string, _blob: Blob): Promise<void> {
  throw new Error("not available");
}
