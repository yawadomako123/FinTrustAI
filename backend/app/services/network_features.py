"""Network / account-history features for the laundering ("network") model.

Two implementations of the SAME features:
  - build_network_features(df): vectorised, for training on millions of rows (IBM AML)
  - NetworkLedger.features(...): streaming, for scoring live transactions one at a time

tests/test_network_features.py checks that both give identical values on the same
sequence, so the model sees at serving time exactly what it learned from.

Every feature uses ONLY transactions strictly before the current one (no look-ahead),
and none uses raw amounts or currencies (IBM AML mixes USD, EUR, BTC, ...), so the
model transfers to our mobile-money setting.
"""
from __future__ import annotations

import math
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone

import numpy as np
import pandas as pd

NO_HISTORY_SECS = 30 * 24 * 3600.0  # "never" is encoded as 30 days

NETWORK_FEATURES = [
    "s_out_prior",            # sender's earlier outgoing transfers
    "s_in_prior",             # sender's earlier incoming transfers (money in, then out = pass-through)
    "s_distinct_receivers",   # how many different accounts the sender has paid before
    "r_in_prior",             # recipient's earlier incoming transfers
    "r_distinct_senders",     # how many different accounts paid the recipient before (fan-in)
    "r_out_prior",            # recipient's earlier outgoing transfers
    "pair_prior",             # earlier transfers on this exact sender->recipient pair (0 = new recipient)
    "amount_vs_sender_mean",  # amount / sender's earlier average outgoing amount (1 if no history)
    "log_secs_since_s_prev_out",
    "log_secs_since_s_last_in",  # small = received money just before sending it on
    "hour",
    "self_transfer",
    "r_is_new",               # recipient never seen before
]


def build_network_features(df: pd.DataFrame) -> pd.DataFrame:
    """df columns: time (datetime64), sender, receiver, amount. Returns features aligned to df.index.
    Rows are processed in time order; ties keep the original order."""
    d = df[["time", "sender", "receiver", "amount"]].copy()
    d["time"] = pd.to_datetime(d["time"], utc=True)  # naive times are treated as UTC, like the live ledger
    d["_i"] = np.arange(len(d))
    d = d.sort_values(["time", "_i"], kind="stable")
    # seconds since epoch, independent of pandas' internal time unit (ns / us / s)
    t = (d["time"] - pd.Timestamp("1970-01-01", tz="UTC")).dt.total_seconds()

    out = pd.DataFrame(index=d.index)
    g_s = d.groupby("sender", sort=False)
    out["s_out_prior"] = g_s.cumcount()
    out["s_distinct_receivers"] = (~d.duplicated(["sender", "receiver"])).astype(int).groupby(d["sender"], sort=False).cumsum() \
        - (~d.duplicated(["sender", "receiver"])).astype(int)
    out["pair_prior"] = d.groupby(["sender", "receiver"], sort=False).cumcount()
    prev_amt_sum = g_s["amount"].cumsum() - d["amount"]
    out["amount_vs_sender_mean"] = np.where(out["s_out_prior"] > 0, d["amount"] / (prev_amt_sum / out["s_out_prior"].clip(lower=1)), 1.0)
    prev_out_t = t.groupby(d["sender"], sort=False).shift()
    out["log_secs_since_s_prev_out"] = np.log1p((t - prev_out_t).fillna(NO_HISTORY_SECS).clip(lower=0))

    g_r = d.groupby("receiver", sort=False)
    out["r_in_prior"] = g_r.cumcount()
    first_pair = (~d.duplicated(["receiver", "sender"])).astype(int)
    out["r_distinct_senders"] = first_pair.groupby(d["receiver"], sort=False).cumsum() - first_pair

    # Cross-role counts need a combined event stream: each transfer is an OUT for the sender
    # and an IN for the receiver. Order: by time, then row; within one row the OUT comes first,
    # so a self-transfer does not count itself.
    ev = pd.DataFrame({
        "acct": np.concatenate([d["sender"].to_numpy(), d["receiver"].to_numpy()]),
        "pos": np.concatenate([np.arange(len(d)), np.arange(len(d))]),
        "role": np.concatenate([np.zeros(len(d), int), np.ones(len(d), int)]),  # 0 = out, 1 = in
        "t": np.concatenate([t.to_numpy(), t.to_numpy()]),
    }).sort_values(["pos", "role"], kind="stable")
    ge = ev.groupby("acct", sort=False)
    ev["in_before"] = ge["role"].cumsum() - ev["role"]           # ins strictly before this event
    ev["out_before"] = ge.cumcount() - ev["in_before"]
    in_t = ev["t"].where(ev["role"] == 1)
    # last incoming time strictly before each event (vectorised: forward-fill, then step back one event)
    ev["last_in_t"] = in_t.groupby(ev["acct"], sort=False).ffill().groupby(ev["acct"], sort=False).shift()
    outs = ev[ev["role"] == 0].set_index("pos")
    ins = ev[ev["role"] == 1].set_index("pos")
    pos = np.arange(len(d))
    out["s_in_prior"] = outs.loc[pos, "in_before"].to_numpy()
    # for a self-transfer the receiver's "earlier outs" would include this same row's OUT side
    out["r_out_prior"] = ins.loc[pos, "out_before"].to_numpy() - (d["sender"] == d["receiver"]).astype(int).to_numpy()
    last_in = outs.loc[pos, "last_in_t"].to_numpy()
    out["log_secs_since_s_last_in"] = np.log1p(np.clip(np.where(np.isnan(last_in), NO_HISTORY_SECS, t.to_numpy() - last_in), 0, None))
    out["r_is_new"] = ((out["r_in_prior"] == 0) & (out["r_out_prior"] == 0)).astype(int)

    out["hour"] = d["time"].dt.hour.to_numpy()
    out["self_transfer"] = (d["sender"] == d["receiver"]).astype(int).to_numpy()
    return out[NETWORK_FEATURES].reindex(df.index).astype(float)


@dataclass
class _Acct:
    outs: int = 0
    ins: int = 0
    out_amount: float = 0.0
    last_out: float | None = None
    last_in: float | None = None
    receivers: set = field(default_factory=set)
    senders: set = field(default_factory=set)


@dataclass
class NetworkLedger:
    """Streaming version for live scoring. Call features() BEFORE record() for each transaction."""
    accts: dict = field(default_factory=lambda: defaultdict(_Acct))
    pairs: dict = field(default_factory=lambda: defaultdict(int))

    @staticmethod
    def _utc(at: datetime) -> datetime:
        return at.replace(tzinfo=timezone.utc) if at.tzinfo is None else at.astimezone(timezone.utc)

    def features(self, sender: str, receiver: str, amount: float, at: datetime) -> dict:
        at = self._utc(at)
        ts = at.timestamp()
        s, r = self.accts[sender], self.accts[receiver]
        s_last_in = s.last_in
        return {
            "s_out_prior": s.outs,
            "s_in_prior": s.ins,
            "s_distinct_receivers": len(s.receivers),
            "r_in_prior": r.ins,
            "r_distinct_senders": len(r.senders),
            "r_out_prior": r.outs,
            "pair_prior": self.pairs[(sender, receiver)],
            "amount_vs_sender_mean": amount / (s.out_amount / s.outs) if s.outs else 1.0,
            "log_secs_since_s_prev_out": math.log1p(max(0.0, ts - s.last_out) if s.last_out is not None else NO_HISTORY_SECS),
            "log_secs_since_s_last_in": math.log1p(max(0.0, ts - s_last_in) if s_last_in is not None else NO_HISTORY_SECS),
            "hour": at.hour,
            "self_transfer": int(sender == receiver),
            "r_is_new": int(r.ins == 0 and r.outs == 0),
        }

    def record(self, sender: str, receiver: str, amount: float, at: datetime) -> None:
        ts = self._utc(at).timestamp()
        s = self.accts[sender]
        s.outs += 1; s.out_amount += amount; s.last_out = ts; s.receivers.add(receiver)
        r = self.accts[receiver]
        r.ins += 1; r.last_in = ts; r.senders.add(sender)
        self.pairs[(sender, receiver)] += 1
