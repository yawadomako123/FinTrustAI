"""API contract. Mirrors frontend/lib/types.ts — change both together."""
from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field, model_validator

TransactionType = Literal["PAYMENT", "TRANSFER", "CASH_OUT", "CASH_IN", "DEBIT"]
RiskBand = Literal["normal", "review", "high"]


# ---------- Fraud ----------
class TransactionInput(BaseModel):
    transaction_type: TransactionType
    amount: float = Field(gt=0, le=1e11)
    step: int = Field(ge=0, le=100_000, description="Hour index since simulation start (PaySim step)")
    old_balance_origin: float = Field(ge=0, le=1e11)
    new_balance_origin: float = Field(ge=0, le=1e11)
    old_balance_destination: float = Field(ge=0, le=1e11)
    new_balance_destination: float = Field(ge=0, le=1e11)
    name_origin: Optional[str] = Field(default=None, max_length=40, description="Sender account ID")
    name_destination: Optional[str] = Field(default=None, max_length=40, description="Recipient account ID")
    # --- transaction identity & context (optional; enables behaviour checks) ---
    reference: Optional[str] = Field(default=None, max_length=64, description="Provider's transaction reference ID")
    channel: Optional[Literal["app", "ussd", "agent", "web", "api"]] = None
    device_id: Optional[str] = Field(default=None, max_length=64, description="Device fingerprint / handset ID")
    location: Optional[str] = Field(default=None, max_length=60, description="Where the transaction was made (city or region)")
    event_time: Optional[datetime] = Field(default=None, description="When it happened; defaults to now")


class ScoreReason(BaseModel):
    feature: str
    label: str
    direction: Literal["raises", "lowers"]
    weight: float
    source: Literal["model", "behaviour"] = "model"


class Signal(BaseModel):
    """A behaviour rule that fired, with the evidence behind it."""
    rule: str
    label: str
    weight: float  # this rule's own risk contribution, 0-1


class FraudScore(BaseModel):
    transaction_id: Optional[str] = None
    reference: Optional[str] = None
    probability: float  # final risk from all layers combined
    model_probability: Optional[float] = None  # ML model alone
    behaviour_probability: Optional[float] = None  # behaviour rules alone
    network_probability: Optional[float] = None  # network (AML) model alone, if loaded
    signals: list[Signal] = Field(default_factory=list)
    risk_band: RiskBand
    recommended_action: Literal["allow", "review", "hold"]
    reasons: list[ScoreReason]
    reviewer_checklist: list[str]
    model_version: str
    scored_at: str


class ReviewInput(BaseModel):
    decision: Literal["cleared", "held", "escalated"]
    note: Optional[str] = Field(default=None, max_length=500)


class StoredTransaction(BaseModel):
    id: str
    created_at: str
    transaction: TransactionInput
    probability: float
    risk_band: RiskBand
    model_version: str
    review: Optional[dict] = None


# ---------- Financial access ----------
SourceType = Literal["self-reported", "country context", "model-derived"]


class AccessProfileInput(BaseModel):
    kind: Literal["individual", "business"]
    country: str = Field(min_length=3, max_length=3)
    has_account: bool
    receives_digital_payments: bool
    saves_regularly: bool
    has_id_document: bool
    owns_mobile_phone: bool
    uses_internet: bool
    borrowed_formally: bool
    keeps_records: Optional[bool] = None
    is_registered: Optional[bool] = None
    years_operating: Optional[int] = Field(default=None, ge=0, le=150)
    employees_band: Optional[Literal["1", "2-5", "6-20", "21+"]] = None


class ReadinessFactor(BaseModel):
    label: str
    source: SourceType
    met: bool
    points: int
    max_points: int
    note: str


class CountryIndicator(BaseModel):
    key: str
    label: str
    value: float
    regional_average: Optional[float] = None
    year: Optional[int] = None  # survey year of this value (Findex data only)


class CountryContext(BaseModel):
    iso3: str
    name: str
    region: str
    indicators: list[CountryIndicator]
    data_status: Literal["illustrative", "findex"]
    source_note: str


class AccessAssessment(BaseModel):
    readiness_score: int
    readiness_band: Literal["Emerging", "Developing", "Ready"]
    factors: list[ReadinessFactor]
    country: CountryContext
    next_steps: list[str]
    disclaimer: str


# ---------- Business efficiency ----------
class EfficiencyInput(BaseModel):
    business_name: Optional[str] = Field(default=None, max_length=60)
    sector: str = Field(min_length=1, max_length=60)
    energy_cost_band: Literal["<5%", "5-15%", "15-30%", ">30%"]
    energy_source: Literal["grid", "grid+generator", "generator", "solar-mix"]
    water_use: Literal["not relevant", "low", "medium", "high"]
    tracks_resources: Literal["no", "sometimes", "monthly"]
    waste_practices: list[str] = Field(default_factory=list, max_length=10)
    upgrades: list[str] = Field(default_factory=list, max_length=10)

    @model_validator(mode="after")
    def _dedupe(self):
        self.waste_practices = list(dict.fromkeys(self.waste_practices))
        self.upgrades = list(dict.fromkeys(self.upgrades))
        return self


class EfficiencyPillar(BaseModel):
    key: str
    label: str
    score: int
    drivers: list[str]


class Recommendation(BaseModel):
    title: str
    why: str
    effort: Literal["Low", "Medium", "High"]


class EfficiencyAssessment(BaseModel):
    overall: int
    band: Literal["Early", "Progressing", "Advanced"]
    pillars: list[EfficiencyPillar]
    recommendations: list[Recommendation]
    verification: Literal["reported"]
    disclaimer: str
