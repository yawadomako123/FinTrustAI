"""The network model is trained on build_network_features (vectorised) and served with
NetworkLedger (streaming). They must agree exactly, or the live model sees different inputs
from the ones it learned on."""
import numpy as np
import pandas as pd

from app.services.network_features import NETWORK_FEATURES, NetworkLedger, build_network_features


def _sequence(n=400, seed=3):
    rng = np.random.default_rng(seed)
    accts = [f"A{i}" for i in range(25)]
    t0 = pd.Timestamp("2022-09-01", tz="UTC")
    rows = []
    for i in range(n):
        s = rng.choice(accts)
        r = s if rng.random() < 0.03 else rng.choice(accts)  # occasional self-transfer
        minutes = int(i * 7 + (0 if rng.random() < 0.15 else rng.integers(0, 5)))  # includes equal timestamps
        rows.append({"time": t0 + pd.Timedelta(minutes=minutes), "sender": s, "receiver": r, "amount": float(rng.uniform(5, 5000))})
    df = pd.DataFrame(rows).sample(frac=1, random_state=1)  # shuffled: builder must sort by time itself
    return df


def test_vectorised_and_streaming_features_match():
    df = _sequence()
    vec = build_network_features(df)
    led = NetworkLedger()
    order = df.assign(_i=np.arange(len(df))).sort_values(["time", "_i"], kind="stable")
    for idx, row in order.iterrows():
        at = row["time"].to_pydatetime()
        live = led.features(row["sender"], row["receiver"], row["amount"], at)
        led.record(row["sender"], row["receiver"], row["amount"], at)
        for f in NETWORK_FEATURES:
            assert np.isclose(vec.loc[idx, f], live[f], rtol=1e-9, atol=1e-9), (f, idx, vec.loc[idx, f], live[f])


def test_no_look_ahead():
    """A transaction's features must not change when later transactions are added."""
    df = _sequence(200)
    full = build_network_features(df)
    early = df[df["time"] <= df["time"].quantile(0.5)]
    part = build_network_features(early)
    assert np.allclose(full.loc[early.index].to_numpy(), part.to_numpy())
