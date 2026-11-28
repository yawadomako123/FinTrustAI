"""Feature engineering shared by training (ml/src) and serving (this API).

Training and the API must build features with this same function, otherwise the
model sees different inputs in production than it was trained on.
Input columns use the PaySim names: type, amount, step, oldbalanceOrg,
newbalanceOrig, oldbalanceDest, newbalanceDest.
"""
from __future__ import annotations

import pandas as pd

TYPES = ["PAYMENT", "TRANSFER", "CASH_OUT", "CASH_IN", "DEBIT"]

FEATURES = [
    "amount", "hour", "oldbalanceOrg", "newbalanceOrig", "oldbalanceDest", "newbalanceDest",
    "errorBalanceOrig", "errorBalanceDest", "origEmptied", "destNoChange",
    *[f"type_{t}" for t in TYPES],
]

API_TO_PAYSIM = {
    "transaction_type": "type",
    "amount": "amount",
    "step": "step",
    "old_balance_origin": "oldbalanceOrg",
    "new_balance_origin": "newbalanceOrig",
    "old_balance_destination": "oldbalanceDest",
    "new_balance_destination": "newbalanceDest",
}


def build_features(df: pd.DataFrame) -> pd.DataFrame:
    out = pd.DataFrame(index=df.index)
    out["amount"] = df["amount"].astype(float)
    out["hour"] = (df["step"].astype(int) % 24).astype(int)
    for c in ["oldbalanceOrg", "newbalanceOrig", "oldbalanceDest", "newbalanceDest"]:
        out[c] = df[c].astype(float)
    out["errorBalanceOrig"] = out["newbalanceOrig"] + out["amount"] - out["oldbalanceOrg"]
    out["errorBalanceDest"] = out["oldbalanceDest"] + out["amount"] - out["newbalanceDest"]
    out["origEmptied"] = ((out["oldbalanceOrg"] > 0) & (out["newbalanceOrig"] <= 0.5)).astype(int)
    out["destNoChange"] = ((out["oldbalanceDest"] == 0) & (out["newbalanceDest"] == 0)).astype(int)
    for t in TYPES:
        out[f"type_{t}"] = (df["type"] == t).astype(int)
    return out[FEATURES]


def api_row_to_frame(payload: dict) -> pd.DataFrame:
    return pd.DataFrame([{API_TO_PAYSIM[k]: payload[k] for k in API_TO_PAYSIM}])
