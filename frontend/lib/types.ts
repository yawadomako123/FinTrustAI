// Shared API contract. Mirrors the FastAPI Pydantic schemas (backend/app/schemas).
// Field names follow the plan; the backend maps them to PaySim columns.

export type TransactionType = "PAYMENT" | "TRANSFER" | "CASH_OUT" | "CASH_IN" | "DEBIT";
export type RiskBand = "normal" | "review" | "high";
export type RecommendedAction = "allow" | "review" | "hold";

export interface TransactionInput {
  transaction_type: TransactionType;
  amount: number;
  step: number; // hour index since simulation start (PaySim "step")
  old_balance_origin: number;
  new_balance_origin: number;
  old_balance_destination: number;
  new_balance_destination: number;
  name_origin?: string; // sender account ID
  name_destination?: string; // recipient account ID
  // identity & context (optional; enables the behaviour checks)
  reference?: string; // provider's transaction reference
  channel?: "app" | "ussd" | "agent" | "web" | "api";
  device_id?: string;
  location?: string;
  event_time?: string; // ISO time; defaults to now
}

export interface ScoreReason {
  feature: string;
  label: string; // plain-language explanation
  direction: "raises" | "lowers";
  weight: number; // relative contribution, 0-1
  source?: "model" | "behaviour";
}

export interface Signal { rule: string; label: string; weight: number }

export interface FraudScore {
  transaction_id?: string; // assigned by the backend when it stores the scored transaction
  reference?: string;
  probability: number; // 0-1, all layers combined
  model_probability?: number; // ML model alone
  behaviour_probability?: number; // behaviour rules alone
  signals?: Signal[];
  risk_band: RiskBand;
  recommended_action: RecommendedAction;
  reasons: ScoreReason[];
  reviewer_checklist: string[];
  model_version: string;
  scored_at: string;
}

export type ReviewDecision = "cleared" | "held" | "escalated";

export interface ScoredTransaction extends TransactionInput {
  id: string;
  timestamp: string;
  score: FraudScore;
  review?: { decision: ReviewDecision; at: string };
  actual_fraud?: boolean; // replay mode only: the true label, used to mark the model right or wrong
  app_name?: string; // workspace only: which connected system sent it
}

export interface ReplayTransaction extends TransactionInput { is_fraud: boolean }

export interface ReplaySet {
  source: string;
  note: string;
  test_steps: [number, number];
  test_fraud_rate: number;
  sample_fraud_rate: number;
  transactions: ReplayTransaction[];
}

// ---------- Financial access ----------
export type ProfileKind = "individual" | "business";
export type SourceType = "self-reported" | "country context" | "model-derived";

export interface AccessProfileInput {
  kind: ProfileKind;
  country: string; // ISO3
  has_account: boolean;
  receives_digital_payments: boolean;
  saves_regularly: boolean;
  has_id_document: boolean;
  owns_mobile_phone: boolean;
  uses_internet: boolean;
  borrowed_formally: boolean;
  // business-only
  keeps_records?: boolean;
  is_registered?: boolean;
  years_operating?: number;
  employees_band?: "1" | "2-5" | "6-20" | "21+";
}

export interface ReadinessFactor {
  label: string;
  source: SourceType;
  met: boolean;
  points: number;
  max_points: number;
  note: string;
}

export interface CountryIndicator {
  key: string;
  label: string;
  value: number; // percent of adults (15+)
  regional_average?: number | null;
  year?: number; // survey year (real Findex data)
}

export interface CountryContext {
  iso3: string;
  name: string;
  region: string;
  indicators: CountryIndicator[];
  data_status: "illustrative" | "findex";
  source_note: string;
}

export interface AccessAssessment {
  readiness_score: number; // 0-100
  readiness_band: "Emerging" | "Developing" | "Ready";
  factors: ReadinessFactor[];
  country: CountryContext;
  next_steps: string[];
  disclaimer: string;
}

// ---------- Business efficiency ----------
export interface EfficiencyInput {
  business_name?: string;
  sector: string;
  energy_cost_band: "<5%" | "5-15%" | "15-30%" | ">30%";
  energy_source: "grid" | "grid+generator" | "generator" | "solar-mix";
  water_use: "not relevant" | "low" | "medium" | "high";
  tracks_resources: "no" | "sometimes" | "monthly";
  waste_practices: string[];
  upgrades: string[];
}

export interface EfficiencyPillar {
  key: string;
  label: string;
  score: number; // 0-100
  drivers: string[];
}

export interface EfficiencyAssessment {
  overall: number;
  band: "Early" | "Progressing" | "Advanced";
  pillars: EfficiencyPillar[];
  recommendations: { title: string; why: string; effort: "Low" | "Medium" | "High" }[];
  verification: "reported";
  disclaimer: string;
}

// ---------- Model metrics ----------
export interface ConfusionMatrix { tp: number; fp: number; fn: number; tn: number }

export interface ThresholdPoint { threshold: number; precision: number; recall: number; alerts: number; fp: number }

export interface ModelComparisonRow { name: string; precision: number; recall: number; f1: number; pr_auc: number }

export interface ModelMetrics {
  status: "placeholder" | "trained";
  model_version: string;
  dataset: { name: string; rows: number; fraud_rate: number; split: string; note: string };
  threshold: number;
  test: { precision: number; recall: number; f1: number; pr_auc: number; fpr: number; alerts: number; confusion: ConfusionMatrix };
  comparison: ModelComparisonRow[];
  threshold_curve: ThresholdPoint[];
  limitations: string[];
}

// ---------- Red team ----------
export interface RedTeamResult {
  key: string;
  attack: boolean;
  title: string;
  how: string;
  transactions: number;
  model: { probability: number; band: RiskBand };
  engine: { probability: number; band: RiskBand };
  signals: Signal[];
}

export interface RedTeamRun {
  results: RedTeamResult[];
  summary: {
    attacks: number; model_caught: number; model_flagged: number; engine_caught: number; engine_flagged: number;
    controls: number; model_false_alarms: number; engine_false_alarms: number;
  };
}

// ---------- Other models & benchmarks ----------
export interface TestMetrics { precision: number; recall: number; f1: number; pr_auc: number; confusion: ConfusionMatrix }
export interface OtherModels {
  network: null | {
    dataset: string; selected: string; threshold: number; test_rows: number; test_laundering_rate: number;
    test: TestMetrics; comparison: ModelComparisonRow[]; limitations: string[];
    top_features: [string, number][]; data: { rows: number; laundering_rows: number; accounts: number; time_range: [string, string] };
    loaded_in_api: boolean;
  };
  benchmarks: null | Record<string, {
    dataset: string; description: string; rows: number; fraud_rate: number; test_rows: number; selected: string; test: TestMetrics;
  }>;
}

// ---------- Integrations (connected apps) ----------
export type NotifyOn = "review" | "high";

export interface ConnectedApp {
  id: string;
  name: string;
  key_prefix: string;
  webhook_url: string | null;
  notify_on: NotifyOn;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
  scored?: number;
  flagged?: number;
  open_alerts?: number;
  confirmed_fraud?: number;
  confirmed_genuine?: number;
}

export interface NewAppSecrets extends ConnectedApp { api_key: string; webhook_secret?: string }

export interface AppTransaction {
  transaction_id: string;
  reference: string;
  created_at: string;
  transaction: TransactionInput;
  score: FraudScore;
  review: { decision: ReviewDecision; note: string | null; at: string } | null;
  outcome: { outcome: "fraud" | "genuine"; at: string } | null;
}

export interface WebhookDelivery {
  id: number;
  event_id: string;
  event: string;
  transaction_id: string | null;
  url: string;
  status_code: number | null;
  ok: boolean;
  attempts: number;
  error: string | null;
  at: string;
}

export interface ReceivedWebhook { at: string; signature_valid: boolean; type: string | null; event: unknown }

// ---------- Workspace (the bank's own data) ----------
export interface WorkspaceTransaction extends AppTransaction { app_id: string; app_name: string }

export interface WorkspaceStats {
  scored: number; high: number; review: number; open_alerts: number; decided: number;
  confirmed_fraud: number; confirmed_genuine: number; apps: number; apps_with_webhook: number;
}

// ---------- Test on your data ----------
export interface EvalRow extends TransactionInput { is_fraud?: boolean }
export interface EvalResult {
  reference: string | null;
  probability: number;
  model_probability: number | null;
  behaviour_probability: number | null;
  risk_band: RiskBand;
  recommended_action: RecommendedAction;
  top_reason: string | null;
  signals: string[];
}
