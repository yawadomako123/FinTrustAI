"""Transparent rule-based assessments. Mirrors frontend/lib/mock/assess.ts."""
from __future__ import annotations

from ..schemas import (
    AccessAssessment, AccessProfileInput, CountryContext, EfficiencyAssessment, EfficiencyInput,
    EfficiencyPillar, ReadinessFactor, Recommendation,
)

NEXT_STEP = {
    "Has a bank or mobile money account": "Open a mobile money or basic bank account; many need only an ID and a phone.",
    "Receives payments digitally": "Ask customers or employers to pay digitally to build a visible transaction history.",
    "Saves regularly": "Set up a small automatic saving into a mobile money or bank savings wallet.",
    "Has an ID document": "Get a national ID card; it is the first requirement for most accounts.",
    "Keeps written or digital business records": "Start a simple daily sales and expenses log (a notebook or free app works).",
    "Business is registered": "Register the business with the national registrar to unlock business accounts.",
    "Has borrowed formally before": "A small formal loan (microfinance or mobile credit), repaid on time, starts a credit history.",
    "Owns a mobile phone": "A basic mobile phone unlocks mobile money, the most common first account.",
    "Uses the internet": "Mobile internet gives access to banking apps and online lenders.",
    "Operating for 2+ years": "Keep records as the business grows; a longer track record lowers perceived risk.",
}


def assess_access(p: AccessProfileInput, country: CountryContext) -> AccessAssessment:
    def f(label: str, met: bool, max_points: int, note: str) -> ReadinessFactor:
        return ReadinessFactor(label=label, source="self-reported", met=met, points=max_points if met else 0, max_points=max_points, note=note)

    factors = [
        f("Has a bank or mobile money account", p.has_account, 20, "An account is the entry point to formal savings, payments and credit."),
        f("Receives payments digitally", p.receives_digital_payments, 15, "Digital income creates a transaction history lenders can understand."),
        f("Saves regularly", p.saves_regularly, 15, "Regular saving signals capacity to manage repayments."),
        f("Has an ID document", p.has_id_document, 10, "Needed for account opening (KYC) at most institutions."),
        f("Owns a mobile phone", p.owns_mobile_phone, 10, "Required for mobile money and most digital finance."),
        f("Uses the internet", p.uses_internet, 5, "Opens access to app-based banking and online services."),
        f("Has borrowed formally before", p.borrowed_formally, 10, "Existing credit history, if repaid, helps future applications."),
    ]
    if p.kind == "business":
        factors += [
            f("Keeps written or digital business records", bool(p.keeps_records), 10, "Records let a lender see revenue and costs."),
            f("Business is registered", bool(p.is_registered), 10, "Registration is often required for business accounts and loans."),
            f("Operating for 2+ years", (p.years_operating or 0) >= 2, 5, "A longer track record reduces perceived risk."),
        ]
    total = sum(x.max_points for x in factors)
    got = sum(x.points for x in factors)
    score = round(got / total * 100)
    band = "Ready" if score >= 70 else "Developing" if score >= 40 else "Emerging"
    missing = sorted((x for x in factors if not x.met), key=lambda x: -x.max_points)[:3]
    return AccessAssessment(
        readiness_score=score, readiness_band=band, factors=factors, country=country,
        next_steps=[NEXT_STEP.get(x.label, x.note) for x in missing],
        disclaimer="This is a readiness indicator for discussion, not a credit approval or lending decision. Country figures describe the population, not this person or business.",
    )


def _clamp(n: float) -> int:
    return max(0, min(100, round(n)))


SRC_LABEL = {"grid": "grid only", "grid+generator": "grid with generator backup", "generator": "mainly generator", "solar-mix": "solar with grid or battery"}


def assess_efficiency(i: EfficiencyInput) -> EfficiencyAssessment:
    up, waste = set(i.upgrades), i.waste_practices
    energy = _clamp({"<5%": 80, "5-15%": 65, "15-30%": 45, ">30%": 25}[i.energy_cost_band]
                    + {"grid": 0, "grid+generator": -10, "generator": -20, "solar-mix": 15}[i.energy_source]
                    + (10 if "LED lighting" in up else 0))
    water_relevant = i.water_use != "not relevant"
    water = _clamp({"low": 75, "medium": 55, "high": 35}[i.water_use] + (20 if "Water-saving taps or fittings" in up else 0)) if water_relevant else None
    waste_score = _clamp(20 + len(waste) * 20)
    equipment = _clamp(25 + 25 * len(up & {"Energy-efficient fridge or motors", "Solar panels or solar water heating", "Regular equipment maintenance"}))
    measure = {"no": 15, "sometimes": 50, "monthly": 90}[i.tracks_resources]

    pillars = [EfficiencyPillar(key="energy", label="Energy", score=energy, drivers=[f"Energy is {i.energy_cost_band} of monthly costs", f"Power source: {SRC_LABEL[i.energy_source]}"])]
    if water is not None:
        pillars.append(EfficiencyPillar(key="water", label="Water", score=water, drivers=[f"Reported water use: {i.water_use}"]))
    pillars += [
        EfficiencyPillar(key="waste", label="Waste", score=waste_score, drivers=waste or ["No waste practices reported"]),
        EfficiencyPillar(key="equipment", label="Equipment", score=equipment, drivers=i.upgrades or ["No efficiency upgrades reported"]),
        EfficiencyPillar(key="measurement", label="Measurement", score=measure, drivers=[f"Tracks resource use: {i.tracks_resources}"]),
    ]
    overall = round(sum(p.score for p in pillars) / len(pillars))

    recs: list[Recommendation] = []
    if i.tracks_resources != "monthly":
        recs.append(Recommendation(title="Record your energy and water bills every month", why="You can't improve what you don't measure; it also gives lenders evidence of savings.", effort="Low"))
    if "LED lighting" not in up:
        recs.append(Recommendation(title="Switch to LED lighting", why="Uses far less electricity than older bulbs for the same light.", effort="Low"))
    if i.energy_source in ("generator", "grid+generator"):
        recs.append(Recommendation(title="Price a solar-plus-battery setup", why="Generator fuel is often the most expensive power; asset finance can spread the cost.", effort="High"))
    if "Regular equipment maintenance" not in up:
        recs.append(Recommendation(title="Schedule regular equipment maintenance", why="Clean, serviced machines use less power and break down less often.", effort="Low"))
    if len(waste) < 2:
        recs.append(Recommendation(title="Separate and sell recyclables", why="Plastics, metal and cardboard can earn income instead of costing disposal fees.", effort="Low"))
    if water_relevant and "Water-saving taps or fittings" not in up:
        recs.append(Recommendation(title="Fit water-saving taps or fittings", why="A low-cost change that cuts water bills where use is high.", effort="Medium"))

    return EfficiencyAssessment(
        overall=overall, band="Advanced" if overall >= 70 else "Progressing" if overall >= 45 else "Early",
        pillars=pillars, recommendations=recs[:5], verification="reported",
        disclaimer="Based only on answers the business reported. It is a readiness profile, not a verified environmental rating or audit.",
    )
