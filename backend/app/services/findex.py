"""Country context, shaped like Global Findex indicators (% of adults 15+).

If backend/data/findex.json exists (produced by the data pipeline from the real
World Bank download) it is used and marked data_status="findex". Otherwise the
ILLUSTRATIVE placeholder values below are served. They are not official figures.
"""
from __future__ import annotations

import json
from pathlib import Path

from ..schemas import CountryContext, CountryIndicator

DATA_FILE = Path(__file__).resolve().parents[2] / "data" / "findex.json"
NOTE = "Illustrative placeholder values. Replace with World Bank Global Findex data before the demo."

LABELS = {
    "account": "Has an account (bank or mobile money)",
    "mobile_money": "Has a mobile money account",
    "digital_payments": "Made or received a digital payment",
    "saved_formally": "Saved at a financial institution or mobile money",
    "borrowed_formally": "Borrowed from a formal lender",
    "mobile_phone": "Owns a mobile phone",
    "internet": "Used the internet in the past year",
    "resilience": "Could raise emergency funds within 30 days",
}

ROWS = [
    ("GHA", "Ghana", "Sub-Saharan Africa", [68, 60, 62, 38, 12, 86, 58, 52]),
    ("NGA", "Nigeria", "Sub-Saharan Africa", [46, 11, 40, 30, 7, 84, 48, 49]),
    ("KEN", "Kenya", "Sub-Saharan Africa", [79, 68, 76, 47, 40, 90, 52, 58]),
    ("CIV", "Côte d'Ivoire", "Sub-Saharan Africa", [52, 47, 49, 22, 9, 82, 45, 50]),
    ("RWA", "Rwanda", "Sub-Saharan Africa", [74, 60, 64, 38, 17, 75, 33, 45]),
    ("ZAF", "South Africa", "Sub-Saharan Africa", [85, 25, 80, 40, 17, 93, 70, 56]),
    ("IND", "India", "South Asia", [78, 5, 35, 25, 12, 82, 45, 54]),
    ("BGD", "Bangladesh", "South Asia", [53, 29, 37, 13, 9, 82, 38, 47]),
]
REGIONAL = {
    "Sub-Saharan Africa": [55, 33, 49, 26, 11, 82, 42, 48],
    "South Asia": [68, 9, 34, 21, 11, 80, 41, 50],
}


def _illustrative() -> list[CountryContext]:
    keys = list(LABELS)
    return [
        CountryContext(
            iso3=iso3, name=name, region=region, data_status="illustrative", source_note=NOTE,
            indicators=[CountryIndicator(key=k, label=LABELS[k], value=vals[i], regional_average=REGIONAL.get(region, [None] * 8)[i]) for i, k in enumerate(keys)],
        )
        for iso3, name, region, vals in ROWS
    ]


def _load() -> list[CountryContext]:
    if DATA_FILE.exists():
        raw = json.loads(DATA_FILE.read_text(encoding="utf-8"))
        return [CountryContext(**{**c, "data_status": "findex"}) for c in raw]
    return _illustrative()


COUNTRIES: list[CountryContext] = _load()


def get_country(iso3: str) -> CountryContext | None:
    iso3 = iso3.upper()
    return next((c for c in COUNTRIES if c.iso3 == iso3), None)
