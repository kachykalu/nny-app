import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { App } from "antd";
import { api, type AppState } from "./api";

type Ctx = {
  data: AppState | null;
  error: string;
  rev: number;
  reload: () => Promise<void>;
  /** Run a change on the server, then refresh. Shows errors; returns false if it failed. */
  run: (fn: () => Promise<unknown>, done?: string) => Promise<boolean>;
};

const DataCtx = createContext<Ctx>(null!);
export const useData = () => useContext(DataCtx);

export function DataProvider({ children }: { children: ReactNode }) {
  const { message } = App.useApp();
  const [data, setData] = useState<AppState | null>(null);
  const [error, setError] = useState("");
  const [rev, setRev] = useState(0);

  const reload = useCallback(async () => {
    try {
      setData(await api<AppState>("GET", "state"));
      setRev((r) => r + 1);
      setError("");
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    reload();
    const onFocus = () => document.visibilityState === "visible" && reload();
    document.addEventListener("visibilitychange", onFocus);
    return () => document.removeEventListener("visibilitychange", onFocus);
  }, [reload]);

  const run = useCallback(
    async (fn: () => Promise<unknown>, done?: string) => {
      try {
        await fn();
        await reload();
        if (done) message.success(done);
        return true;
      } catch (e: any) {
        message.error(e.message);
        return false;
      }
    },
    [reload, message],
  );

  return <DataCtx.Provider value={{ data, error, rev, reload, run }}>{children}</DataCtx.Provider>;
}
