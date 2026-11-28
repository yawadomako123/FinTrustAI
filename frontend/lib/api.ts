import type {
  AccessAssessment, AccessProfileInput, CountryContext, EfficiencyAssessment, EfficiencyInput,
  FraudScore, ModelMetrics, OtherModels, RedTeamRun, ReplaySet, ReviewDecision, TransactionInput,
} from "./types";
import { scoreTransaction } from "./mock/scoring";
import { assessAccess, assessEfficiency } from "./mock/assess";
import { COUNTRIES } from "./mock/findex";
import { PLACEHOLDER_METRICS } from "./mock/metrics";

// Set NEXT_PUBLIC_API_URL (e.g. http://localhost:8000) to use the FastAPI backend.
// Without it, the app runs on built-in demo data so the UI can be built and demoed now.
const BASE = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");
export const API_MODE: "live" | "demo" = BASE ? "live" : "demo";

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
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
  scoreTransaction: (t: TransactionInput) => (BASE ? call<FraudScore>("/api/fraud/score", post(t)) : delay(scoreTransaction(t), 60)),
  countries: () => (BASE ? call<CountryContext[]>("/api/access/countries") : delay(COUNTRIES, 100)),
  assessAccess: (p: AccessProfileInput) => (BASE ? call<AccessAssessment>("/api/access/assess", post(p)) : delay(assessAccess(p), 400)),
  assessEfficiency: (i: EfficiencyInput) => (BASE ? call<EfficiencyAssessment>("/api/business/efficiency-assess", post(i)) : delay(assessEfficiency(i), 400)),
  reviewTransaction: (id: string, decision: ReviewDecision) =>
    BASE ? call<unknown>(`/api/transactions/${encodeURIComponent(id)}/review`, post({ decision })) : delay(null, 50),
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
};
