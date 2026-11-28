import type {
  AccessAssessment, AccessProfileInput, EfficiencyAssessment, EfficiencyInput, EfficiencyPillar, ReadinessFactor,
} from "../types";
import { getCountry } from "./findex";

// ---------- Financial-access readiness (transparent points, not a credit decision) ----------
export function assessAccess(p: AccessProfileInput): AccessAssessment {
  const f = (label: string, met: boolean, max: number, note: string, source: ReadinessFactor["source"] = "self-reported"): ReadinessFactor =>
    ({ label, met, points: met ? max : 0, max_points: max, note, source });

  const factors: ReadinessFactor[] = [
    f("Has a bank or mobile money account", p.has_account, 20, "An account is the entry point to formal savings, payments and credit."),
    f("Receives payments digitally", p.receives_digital_payments, 15, "Digital income creates a transaction history lenders can understand."),
    f("Saves regularly", p.saves_regularly, 15, "Regular saving signals capacity to manage repayments."),
    f("Has an ID document", p.has_id_document, 10, "Needed for account opening (KYC) at most institutions."),
    f("Owns a mobile phone", p.owns_mobile_phone, 10, "Required for mobile money and most digital finance."),
    f("Uses the internet", p.uses_internet, 5, "Opens access to app-based banking and online services."),
    f("Has borrowed formally before", p.borrowed_formally, 10, "Existing credit history, if repaid, helps future applications."),
  ];
  if (p.kind === "business") {
    factors.push(
      f("Keeps written or digital business records", !!p.keeps_records, 10, "Records let a lender see revenue and costs."),
      f("Business is registered", !!p.is_registered, 10, "Registration is often required for business accounts and loans."),
      f("Operating for 2+ years", (p.years_operating ?? 0) >= 2, 5, "A longer track record reduces perceived risk."),
    );
  }
  const max = factors.reduce((s, x) => s + x.max_points, 0);
  const got = factors.reduce((s, x) => s + x.points, 0);
  const readiness_score = Math.round((got / max) * 100);
  const readiness_band = readiness_score >= 70 ? "Ready" : readiness_score >= 40 ? "Developing" : "Emerging";

  const next_steps = factors.filter((x) => !x.met).sort((a, b) => b.max_points - a.max_points).slice(0, 3).map((x) => {
    switch (x.label) {
      case "Has a bank or mobile money account": return "Open a mobile money or basic bank account; many need only an ID and a phone.";
      case "Receives payments digitally": return "Ask customers or employers to pay digitally to build a visible transaction history.";
      case "Saves regularly": return "Set up a small automatic saving into a mobile money or bank savings wallet.";
      case "Has an ID document": return "Get a national ID card; it is the first requirement for most accounts.";
      case "Keeps written or digital business records": return "Start a simple daily sales and expenses log (a notebook or free app works).";
      case "Business is registered": return "Register the business with the national registrar to unlock business accounts.";
      case "Has borrowed formally before": return "A small formal loan (microfinance or mobile credit), repaid on time, starts a credit history.";
      case "Owns a mobile phone": return "A basic mobile phone unlocks mobile money, the most common first account.";
      case "Uses the internet": return "Mobile internet gives access to banking apps and online lenders.";
      case "Operating for 2+ years": return "Keep records as the business grows; a longer track record lowers perceived risk.";
      default: return x.note;
    }
  });

  return {
    readiness_score, readiness_band, factors, next_steps,
    country: getCountry(p.country),
    disclaimer: "This is a readiness indicator for discussion, not a credit approval or lending decision. Country figures describe the population, not this person or business.",
  };
}

// ---------- Business resource-efficiency readiness (reported, not verified) ----------
export const WASTE_OPTIONS = ["Separates waste", "Reuses or repairs items", "Sells or gives away recyclables", "Composts organic waste"];
export const UPGRADE_OPTIONS = ["LED lighting", "Energy-efficient fridge or motors", "Solar panels or solar water heating", "Regular equipment maintenance", "Water-saving taps or fittings"];

export function assessEfficiency(i: EfficiencyInput): EfficiencyAssessment {
  const has = (xs: string[], v: string) => xs.includes(v);
  const energyBase = { "<5%": 80, "5-15%": 65, "15-30%": 45, ">30%": 25 }[i.energy_cost_band];
  const sourceAdj = { grid: 0, "grid+generator": -10, generator: -20, "solar-mix": 15 }[i.energy_source];
  const energy = clamp(energyBase + sourceAdj + (has(i.upgrades, "LED lighting") ? 10 : 0));

  const waterRelevant = i.water_use !== "not relevant";
  const water = waterRelevant
    ? clamp({ low: 75, medium: 55, high: 35 }[i.water_use as "low" | "medium" | "high"] + (has(i.upgrades, "Water-saving taps or fittings") ? 20 : 0))
    : null;

  const waste = clamp(20 + i.waste_practices.length * 20);
  const equipment = clamp(25 + ["Energy-efficient fridge or motors", "Solar panels or solar water heating", "Regular equipment maintenance"].filter((u) => has(i.upgrades, u)).length * 25);
  const measure = { no: 15, sometimes: 50, monthly: 90 }[i.tracks_resources];

  const pillars: EfficiencyPillar[] = [
    { key: "energy", label: "Energy", score: energy, drivers: [`Energy is ${i.energy_cost_band} of monthly costs`, `Power source: ${srcLabel(i.energy_source)}`] },
    ...(water !== null ? [{ key: "water", label: "Water", score: water, drivers: [`Reported water use: ${i.water_use}`] }] : []),
    { key: "waste", label: "Waste", score: waste, drivers: i.waste_practices.length ? i.waste_practices : ["No waste practices reported"] },
    { key: "equipment", label: "Equipment", score: equipment, drivers: i.upgrades.length ? i.upgrades : ["No efficiency upgrades reported"] },
    { key: "measurement", label: "Measurement", score: measure, drivers: [`Tracks resource use: ${i.tracks_resources}`] },
  ];
  const overall = Math.round(pillars.reduce((s, p) => s + p.score, 0) / pillars.length);

  const recs: EfficiencyAssessment["recommendations"] = [];
  if (i.tracks_resources !== "monthly") recs.push({ title: "Record your energy and water bills every month", why: "You can't improve what you don't measure; it also gives lenders evidence of savings.", effort: "Low" });
  if (!has(i.upgrades, "LED lighting")) recs.push({ title: "Switch to LED lighting", why: "Uses far less electricity than older bulbs for the same light.", effort: "Low" });
  if (i.energy_source === "generator" || i.energy_source === "grid+generator") recs.push({ title: "Price a solar-plus-battery setup", why: "Generator fuel is often the most expensive power; asset finance can spread the cost.", effort: "High" });
  if (!has(i.upgrades, "Regular equipment maintenance")) recs.push({ title: "Schedule regular equipment maintenance", why: "Clean, serviced machines use less power and break down less often.", effort: "Low" });
  if (i.waste_practices.length < 2) recs.push({ title: "Separate and sell recyclables", why: "Plastics, metal and cardboard can earn income instead of costing disposal fees.", effort: "Low" });
  if (waterRelevant && !has(i.upgrades, "Water-saving taps or fittings")) recs.push({ title: "Fit water-saving taps or fittings", why: "A low-cost change that cuts water bills where use is high.", effort: "Medium" });

  return {
    overall,
    band: overall >= 70 ? "Advanced" : overall >= 45 ? "Progressing" : "Early",
    pillars, recommendations: recs.slice(0, 5), verification: "reported",
    disclaimer: "Based only on answers the business reported. It is a readiness profile, not a verified environmental rating or audit.",
  };
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
const srcLabel = (s: EfficiencyInput["energy_source"]) =>
  ({ grid: "grid only", "grid+generator": "grid with generator backup", generator: "mainly generator", "solar-mix": "solar with grid or battery" })[s];
