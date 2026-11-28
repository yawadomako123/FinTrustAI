"""Write small FAKE files shaped like each dataset, only to smoke-test the pipeline.
They contain no real data and their metrics mean nothing."""
import sys
from pathlib import Path

import numpy as np
import pandas as pd

out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(1)

n = 30_000
types = rng.choice(["PAYMENT", "TRANSFER", "CASH_OUT", "CASH_IN", "DEBIT"], n, p=[.35, .15, .3, .15, .05])
amount = np.round(np.exp(rng.uniform(np.log(5), np.log(2e6), n)), 2)
old = np.round(amount * rng.uniform(0.5, 4, n), 2)
fraud = (np.isin(types, ["TRANSFER", "CASH_OUT"]) & (rng.random(n) < 0.02)).astype(int)
new = np.where(fraud == 1, 0, np.maximum(old - amount, 0))
old = np.where(fraud == 1, amount, old)
od = np.round(rng.uniform(0, 1e6, n), 2)
pd.DataFrame({"step": np.sort(rng.integers(1, 744, n)), "type": types, "amount": amount, "nameOrig": "C1",
              "oldbalanceOrg": old, "newbalanceOrig": new, "nameDest": "C2", "oldbalanceDest": np.where(fraud == 1, 0, od),
              "newbalanceDest": np.where(fraud == 1, 0, od + amount), "isFraud": fraud, "isFlaggedFraud": 0}
             ).to_csv(out / "PS_sample_log.csv", index=False)

m = 20_000
cc = pd.DataFrame(rng.normal(size=(m, 28)), columns=[f"V{i}" for i in range(1, 29)])
cc.insert(0, "Time", np.sort(rng.uniform(0, 172800, m)))
cc["Amount"] = np.round(rng.exponential(80, m), 2)
cc["Class"] = (rng.random(m) < 0.004).astype(int)
cc.loc[cc.Class == 1, "V14"] -= 4
cc.to_csv(out / "creditcard.csv", index=False)

k = 20_000
bs = pd.DataFrame({"step": np.sort(rng.integers(0, 180, k)), "customer": [f"'C{c}'" for c in rng.integers(0, 800, k)],
                   "age": [f"'{a}'" for a in rng.integers(0, 7, k)], "gender": [f"'{g}'" for g in rng.choice(list("MF"), k)],
                   "zipcodeOri": "'28007'", "merchant": [f"'M{x}'" for x in rng.integers(0, 50, k)], "zipMerchant": "'28007'",
                   "category": [f"'es_{c}'" for c in rng.choice(["transportation", "food", "health", "travel", "leisure"], k)],
                   "amount": np.round(rng.exponential(40, k), 2)})
bs["fraud"] = ((bs["amount"] > 150) & (rng.random(k) < 0.3)).astype(int)
bs.to_csv(out / "bs140513_sample.csv", index=False, quoting=3)
print("samples written to", out)
