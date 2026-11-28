import type { CountryContext } from "../types";

// ILLUSTRATIVE placeholder values, shaped like Global Findex country indicators
// (% of adults aged 15+). They are NOT official figures. Replace with the
// processed Findex table (ml/data/processed/findex.json) served by the API.
const NOTE =
  "Illustrative placeholder values. Replace with World Bank Global Findex data before the demo.";

const LABELS: Record<string, string> = {
  account: "Has an account (bank or mobile money)",
  mobile_money: "Has a mobile money account",
  digital_payments: "Made or received a digital payment",
  saved_formally: "Saved at a financial institution or mobile money",
  borrowed_formally: "Borrowed from a formal lender",
  mobile_phone: "Owns a mobile phone",
  internet: "Used the internet in the past year",
  resilience: "Could raise emergency funds within 30 days",
};

type Row = [string, string, string, number[]];
// order: account, mobile_money, digital_payments, saved_formally, borrowed_formally, mobile_phone, internet, resilience
const ROWS: Row[] = [
  ["GHA", "Ghana", "Sub-Saharan Africa", [68, 60, 62, 38, 12, 86, 58, 52]],
  ["NGA", "Nigeria", "Sub-Saharan Africa", [46, 11, 40, 30, 7, 84, 48, 49]],
  ["KEN", "Kenya", "Sub-Saharan Africa", [79, 68, 76, 47, 40, 90, 52, 58]],
  ["CIV", "Côte d'Ivoire", "Sub-Saharan Africa", [52, 47, 49, 22, 9, 82, 45, 50]],
  ["RWA", "Rwanda", "Sub-Saharan Africa", [74, 60, 64, 38, 17, 75, 33, 45]],
  ["ZAF", "South Africa", "Sub-Saharan Africa", [85, 25, 80, 40, 17, 93, 70, 56]],
  ["IND", "India", "South Asia", [78, 5, 35, 25, 12, 82, 45, 54]],
  ["BGD", "Bangladesh", "South Asia", [53, 29, 37, 13, 9, 82, 38, 47]],
];

const REGIONAL: Record<string, number[]> = {
  "Sub-Saharan Africa": [55, 33, 49, 26, 11, 82, 42, 48],
  "South Asia": [68, 9, 34, 21, 11, 80, 41, 50],
};

const KEYS = Object.keys(LABELS);

export const COUNTRIES: CountryContext[] = ROWS.map(([iso3, name, region, vals]) => ({
  iso3, name, region,
  data_status: "illustrative",
  source_note: NOTE,
  indicators: KEYS.map((key, i) => ({ key, label: LABELS[key], value: vals[i], regional_average: REGIONAL[region]?.[i] })),
}));

export const getCountry = (iso3: string) => COUNTRIES.find((c) => c.iso3 === iso3) ?? COUNTRIES[0];
