import type {
  AccessAssessment, AccessProfileInput, CountryContext, EfficiencyAssessment, EfficiencyInput,
  AppTransaction, ConnectedApp, EvalResult, EvalRow, FraudScore, ModelMetrics, NewAppSecrets, NotifyOn, OtherModels, ReceivedWebhook,
  RedTeamRun, ReplaySet, ReviewDecision, TransactionInput, WebhookDelivery, WorkspaceStats, WorkspaceTransaction,
} from "./types";
import { scoreTransaction } from "./mock/scoring";
import { assessAccess, assessEfficiency } from "./mock/assess";
import { COUNTRIES } from "./mock/findex";
import { PLACEHOLDER_METRICS } from "./mock/metrics";

// Set NEXT_PUBLIC_API_URL (e.g. http://localhost:8000) to use the FastAPI backend.
// Without it, the app runs on built-in demo data so the UI can be built and demoed now.
const BASE = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");
export const API_MODE: "live" | "demo" = BASE ? "live" : "demo";
export const API_BASE = BASE ?? "";
export const API_HOST = BASE ? new URL(BASE).host : "";

// Admin token for managing connected apps, needed only when the API sets FINTRUST_ADMIN_TOKEN.
// Kept for this browser tab only.
const ADMIN_KEY = "fintrust-admin-token";
export const adminToken = {
  get: () => (typeof window === "undefined" ? null : sessionStorage.getItem(ADMIN_KEY)),
  set: (t: string) => sessionStorage.setItem(ADMIN_KEY, t),
  clear: () => sessionStorage.removeItem(ADMIN_KEY),
};
export class AuthError extends Error {}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  // Time limit so a request that hangs (e.g. while the free API restarts) can't freeze the stream.
  // 70 s covers a sleeping free API waking up.
  const res = await fetch(`${BASE}${path}`, {
    signal: AbortSignal.timeout(70_000),
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/v1")) throw new AuthError("Admin token required");
    let detail = `${res.status} ${res.statusText}`;
    try { const j = await res.json(); if (j?.detail) detail = typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail); } catch {}
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

const delay = <T,>(v: T, ms = 250) => new Promise<T>((r) => setTimeout(() => r(v), ms));
const post = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });

export const api = {
  health: () => (BASE
    ? call<{ status: string; model_version: string; threshold_review: number; threshold_high: number }>("/api/health")
    : delay({ status: "ok", model_version: "demo", threshold_review: 0.3, threshold_high: 0.7 })),
  /** Sandbox scoring: the real engine, nothing stored. */
  scoreTransaction: (t: TransactionInput) =>
    BASE
      ? call<FraudScore>("/api/fraud/score", { ...post(t), signal: AbortSignal.timeout(20_000) })
      : delay(scoreTransaction(t), 60),
  countries: () => (BASE ? call<CountryContext[]>("/api/access/countries") : delay(COUNTRIES, 100)),
  assessAccess: (p: AccessProfileInput) => (BASE ? call<AccessAssessment>("/api/access/assess", post(p)) : delay(assessAccess(p), 400)),
  assessEfficiency: (i: EfficiencyInput) => (BASE ? call<EfficiencyAssessment>("/api/business/efficiency-assess", post(i)) : delay(assessEfficiency(i), 400)),
  /** A decision on one of the bank's own transactions (tells the system that sent it, by webhook). */
  reviewTransaction: (id: string, decision: ReviewDecision) =>
    BASE ? call<unknown>(`/api/transactions/${encodeURIComponent(id)}/review`, { ...post({ decision }), headers: adminHeaders() }) : delay(null, 50),
  /** Test on your data: scores rows in order with one behaviour history per session. Stores nothing. */
  evaluateBatch: (sessionId: string, transactions: EvalRow[]) => {
    if (!BASE) return Promise.reject(new Error("Testing on your data needs the FinTrust API (set NEXT_PUBLIC_API_URL)."));
    return call<EvalResult[]>("/api/evaluate/batch", { ...post({ session_id: sessionId, transactions }), signal: AbortSignal.timeout(120_000) });
  },
  replay: () => {
    if (!BASE) return Promise.reject(new Error("Replay needs the FinTrust API (set NEXT_PUBLIC_API_URL) because it scores real data with the trained model."));
    return call<ReplaySet>("/api/replay");
  },
  redTeam: () => {
    if (!BASE) return Promise.reject(new Error("The red-team suite runs inside the FinTrust API (set NEXT_PUBLIC_API_URL)."));
    return call<RedTeamRun>("/api/redteam/run", { method: "POST" });
  },
  otherModels: () => (BASE ? call<OtherModels>("/api/model/other") : delay<OtherModels>({ network: null, benchmarks: null }, 100)),
  modelMetrics: () => (BASE ? call<ModelMetrics>("/api/model/metrics") : delay(PLACEHOLDER_METRICS, 200)),

  integrations: {
    apps: () => admin<ConnectedApp[]>("/apps"),
    create: (body: { name: string; webhook_url?: string | null; notify_on: NotifyOn }) =>
      admin<NewAppSecrets>("/apps", post(body)),
    update: (id: string, body: { webhook_url?: string | null; notify_on?: NotifyOn }) =>
      admin<ConnectedApp>(`/apps/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
    rotateKey: (id: string) => admin<NewAppSecrets>(`/apps/${id}/rotate-key`, { method: "POST" }),
    revoke: (id: string) => admin<ConnectedApp>(`/apps/${id}/revoke`, { method: "POST" }),
    secret: (id: string) => admin<{ webhook_secret: string }>(`/apps/${id}/secret`),
    testWebhook: (id: string) =>
      admin<{ ok: boolean; status_code: number | null; attempts: number; error: string | null }>(`/apps/${id}/test-webhook`, { method: "POST" }),
    deliveries: (id: string) => admin<WebhookDelivery[]>(`/apps/${id}/deliveries`),
    received: (id: string) => admin<ReceivedWebhook[]>(`/apps/${id}/received`),
    transactions: (id: string) => admin<AppTransaction[]>(`/apps/${id}/transactions?limit=50`),
    workspaceTransactions: (limit = 150) => admin<WorkspaceTransaction[]>(`/transactions?limit=${limit}`),
    stats: () => admin<WorkspaceStats>("/stats"),
    clearData: () => admin<{ deleted_transactions: number }>("/clear-data", post({ confirm: "DELETE" })),
  },
};

function adminHeaders(): Record<string, string> {
  const token = adminToken.get();
  return token ? { "X-Admin-Token": token } : {};
}

function admin<T>(path: string, init?: RequestInit): Promise<T> {
  if (!BASE) return Promise.reject(new Error("The workspace needs the FinTrust API (set NEXT_PUBLIC_API_URL)."));
  return call<T>(`/api/integrations${path}`, { ...init, headers: adminHeaders() });
}
