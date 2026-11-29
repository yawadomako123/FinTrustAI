"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { API_MODE, AuthError, adminToken, api } from "@/lib/api";
import type { ConnectedApp, ReviewDecision, ScoredTransaction, WorkspaceStats, WorkspaceTransaction } from "@/lib/types";

// The bank's WORKSPACE: its connected systems and the real transactions they send through the
// Integration API (/v1/score). Shared by Set up, Overview, Monitor and Integrations, refreshed every few
// seconds. Needs the admin token when the server sets one; the sandbox (sample data) never does.
export type WorkspaceStatus = "demo" | "loading" | "signed-out" | "offline" | "ready";

interface WorkspaceState {
  status: WorkspaceStatus;
  apps: ConnectedApp[];
  stats: WorkspaceStats | null;
  txs: ScoredTransaction[];
  error: string | null;
  refresh: () => Promise<void>;
  signIn: (token: string) => Promise<boolean>;
  signOut: () => void;
  review: (id: string, decision: ReviewDecision) => Promise<void>;
}

const Ctx = createContext<WorkspaceState | null>(null);
const POLL_MS = 4000;

export function toScored(w: WorkspaceTransaction): ScoredTransaction {
  return {
    ...w.transaction,
    id: w.transaction_id,
    timestamp: w.created_at,
    score: { ...w.score, transaction_id: w.transaction_id },
    review: w.review ? { decision: w.review.decision, at: w.review.at } : undefined,
    app_name: w.app_name,
  };
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<WorkspaceStatus>(API_MODE === "live" ? "loading" : "demo");
  const [apps, setApps] = useState<ConnectedApp[]>([]);
  const [stats, setStats] = useState<WorkspaceStats | null>(null);
  const [txs, setTxs] = useState<ScoredTransaction[]>([]);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (API_MODE !== "live" || busy.current) return;
    busy.current = true;
    try {
      const [a, s, t] = await Promise.all([api.integrations.apps(), api.integrations.stats(), api.integrations.workspaceTransactions()]);
      setApps(a);
      setStats(s);
      setTxs(t.map(toScored));
      setStatus("ready");
      setError(null);
    } catch (e) {
      if (e instanceof AuthError) setStatus("signed-out");
      else {
        setStatus((st) => (st === "ready" ? st : "offline")); // keep showing the last data during a blip
        setError(e instanceof Error ? e.message : "Workspace unavailable");
      }
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    if (API_MODE !== "live") return;
    const first = setTimeout(refresh, 0);
    const id = setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, POLL_MS);
    return () => { clearTimeout(first); clearInterval(id); };
  }, [refresh]);

  const signIn = useCallback(async (token: string) => {
    adminToken.set(token.trim());
    busy.current = false;
    await refresh();
    try {
      await api.integrations.stats();
      return true;
    } catch {
      adminToken.clear();
      setStatus("signed-out");
      return false;
    }
  }, [refresh]);

  const signOut = useCallback(() => {
    adminToken.clear();
    setApps([]); setStats(null); setTxs([]);
    setStatus("signed-out");
  }, []);

  const review = useCallback(async (id: string, decision: ReviewDecision) => {
    setTxs((prev) => prev.map((t) => (t.id === id ? { ...t, review: { decision, at: new Date().toISOString() } } : t)));
    await api.reviewTransaction(id, decision);
    void refresh();
  }, [refresh]);

  const value = useMemo<WorkspaceState>(
    () => ({ status, apps, stats, txs, error, refresh, signIn, signOut, review }),
    [status, apps, stats, txs, error, refresh, signIn, signOut, review],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkspace() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return v;
}
