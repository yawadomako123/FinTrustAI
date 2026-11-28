"""Fetch real Global Findex indicators from the World Bank's official data API
(source 28, "Global Findex database") and write backend/data/findex.json,
which the API serves instead of the illustrative placeholder values.

    python ml/src/fetch_findex.py

No API key needed; standard library only. For each country it takes the most
recent survey year available for each indicator and records that year.
"""
from __future__ import annotations

import json
import sys
import time
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "backend" / "data" / "findex.json"
FRONTEND_COPY = ROOT / "frontend" / "lib" / "data" / "findex.json"  # used when the web app runs without the API
API = "https://api.worldbank.org/v2/country/{codes}/indicator/{ind}?source=28&format=json&mrnev=1&per_page=200"

# app key -> (World Bank indicator code, label shown in the app)
INDICATORS = {
    "account": ("account.t.d", "Has an account (bank or mobile money)"),
    "mobile_money": ("mobileaccount.t.d", "Has a mobile money account"),
    "digital_payments": ("g20.any", "Made or received a digital payment"),
    "saved_formally": ("fin17a.17a1.d", "Saved at a financial institution or using mobile money"),
    "borrowed_formally": ("fin22a.22a1.22g.d", "Borrowed from a formal institution or using mobile money"),
    "mobile_phone": ("con1", "Owns a mobile phone"),
    "internet": ("Internet", "Has access to the internet"),
    "resilience": ("fin24aP", "Could come up with emergency funds within 30 days"),
}

SSA, SAS = "Sub-Saharan Africa", "South Asia"
COUNTRIES = {  # ISO3 -> region; regional averages use the World Bank aggregates below
    "GHA": SSA, "NGA": SSA, "KEN": SSA, "CIV": SSA, "RWA": SSA, "ZAF": SSA, "UGA": SSA,
    "TZA": SSA, "SEN": SSA, "ZMB": SSA, "ETH": SSA, "CMR": SSA, "IND": SAS, "BGD": SAS, "PAK": SAS,
}
REGION_CODES = {SSA: "SSA", SAS: "SAS"}  # "SSA" = Sub-Saharan Africa (excluding high income)


def fetch(ind: str, codes: list[str]) -> dict[str, tuple[float, int, str]]:
    url = API.format(codes=";".join(codes), ind=ind)
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                payload = json.load(r)
            break
        except Exception as e:  # network hiccup: retry
            if attempt == 2:
                raise SystemExit(f"Could not fetch {ind}: {e}")
            time.sleep(2)
    out = {}
    for row in (payload[1] if len(payload) > 1 and payload[1] else []):
        if row["value"] is not None:
            out[row["countryiso3code"] or row["country"]["id"]] = (round(float(row["value"]), 1), int(row["date"]), row["country"]["value"])
    return out


def main() -> None:
    codes = list(COUNTRIES) + list(REGION_CODES.values())
    data: dict[str, dict[str, tuple[float, int, str]]] = {}
    for key, (ind, _) in INDICATORS.items():
        data[key] = fetch(ind, codes)
        print(f"{key:<18} {ind:<20} {len(data[key])} values", flush=True)

    # Region rows come back keyed by their aggregate code (sometimes blank iso3), so map by name too.
    def region_val(key: str, region: str):
        code = REGION_CODES[region]
        for k, v in data[key].items():
            if k == code or v[2].startswith(region):
                return v
        return None

    countries, years = [], set()
    for iso3, region in COUNTRIES.items():
        inds = []
        for key, (ind, label) in INDICATORS.items():
            v = data[key].get(iso3)
            if v is None:
                continue
            reg = region_val(key, region)
            years.add(v[1])
            inds.append({"key": key, "label": label, "value": v[0], "year": v[1],
                         "regional_average": reg[0] if reg else None})
        if len(inds) < 4:
            print(f"skipping {iso3}: only {len(inds)} indicators available", file=sys.stderr)
            continue
        name = next(v[2] for d in data.values() for k, v in d.items() if k == iso3)
        latest = max(i["year"] for i in inds)
        countries.append({
            "iso3": iso3, "name": name, "region": region, "indicators": inds,
            "data_status": "findex",
            "source_note": f"World Bank Global Findex database (most recent survey: {latest}). Share of adults aged 15+; "
                           f"regional average excludes high-income countries. Retrieved {date.today().isoformat()}.",
        })

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(countries, indent=1, ensure_ascii=False), encoding="utf-8")
    FRONTEND_COPY.parent.mkdir(parents=True, exist_ok=True)
    FRONTEND_COPY.write_text(json.dumps(countries, indent=1, ensure_ascii=False), encoding="utf-8")
    print(f"\nWrote {OUT} — {len(countries)} countries, survey years {sorted(years)}")


if __name__ == "__main__":
    main()
