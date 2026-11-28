"""Behaviour layer: per-account profiles + explainable fraud rules.

The ML model only sees ONE transaction at a time, so a scammer can fool it by
changing that transaction's shape (leave money behind, use a mule that shows the
money arriving, split the theft into pieces). This layer looks at the account's
HISTORY instead, the way industry fraud engines profile behaviour:

  - velocity: how many transfers and how much money left this sender recently
  - new recipient: first time this sender pays this account
  - balance drain: share of the balance sent
  - mule fan-in: how many different senders paid this recipient recently
  - account takeover signs: new device / new location for this sender
  - out-of-pattern amount compared with the sender's usual

Each rule has a weight (its own probability of fraud when it fires). They are hand-set
from known fraud typologies, not learned: once a dataset with account histories is
available (e.g. IBM AML, Sparkov), these features can be fed to the model instead.
The profile store is in memory: fine for a demo, a real deployment would use Redis or
a feature store.
"""
from __future__ import annotations

import math
from collections import defaultdict, deque
from dataclasses import dataclass, field
from datetime import datetime, timedelta

from ..schemas import Signal, TransactionInput
from .network_features import NetworkLedger

OUTGOING = {"TRANSFER", "CASH_OUT", "PAYMENT", "DEBIT"}
MONEY_OUT = {"TRANSFER", "CASH_OUT"}
H1, H24 = timedelta(hours=1), timedelta(hours=24)


@dataclass
class Event:
    at: datetime
    type: str
    amount: float
    balance_before: float
    sender: str | None
    receiver: str | None
    device: str | None
    location: str | None


@dataclass
class ProfileStore:
    by_sender: dict[str, deque[Event]] = field(default_factory=lambda: defaultdict(lambda: deque(maxlen=500)))
    by_receiver: dict[str, deque[Event]] = field(default_factory=lambda: defaultdict(lambda: deque(maxlen=500)))
    known_pairs: set[tuple[str, str]] = field(default_factory=set)
    devices: dict[str, set[str]] = field(default_factory=lambda: defaultdict(set))
    locations: dict[str, set[str]] = field(default_factory=lambda: defaultdict(set))
    ledger: NetworkLedger = field(default_factory=NetworkLedger)  # account network for the network model

    def record(self, t: TransactionInput, at: datetime) -> None:
        e = Event(at, t.transaction_type, t.amount, t.old_balance_origin, t.name_origin, t.name_destination, t.device_id, t.location)
        if t.name_origin:
            self.by_sender[t.name_origin].append(e)
            if t.device_id:
                self.devices[t.name_origin].add(t.device_id)
            if t.location:
                self.locations[t.name_origin].add(t.location)
            if t.name_destination:
                self.known_pairs.add((t.name_origin, t.name_destination))
        if t.name_destination and t.transaction_type in MONEY_OUT:
            self.by_receiver[t.name_destination].append(e)
        flow = money_flow(t)
        if flow:
            self.ledger.record(flow[0], flow[1], t.amount, at)


def money_flow(t: TransactionInput) -> tuple[str, str] | None:
    """(payer, payee) for the network ledger. A CASH_IN moves money TO the customer."""
    if not (t.name_origin and t.name_destination):
        return None
    return (t.name_destination, t.name_origin) if t.transaction_type == "CASH_IN" else (t.name_origin, t.name_destination)


def features(t: TransactionInput, at: datetime, store: ProfileStore) -> dict:
    s, r = t.name_origin, t.name_destination
    hist = [e for e in store.by_sender.get(s, ()) if e.at <= at] if s else []
    out_1h = [e for e in hist if at - e.at <= H1 and e.type in MONEY_OUT]
    out_24h = [e for e in hist if at - e.at <= H24 and e.type in MONEY_OUT]
    inbound_24h = [e for e in store.by_receiver.get(r, ()) if at - e.at <= H24 and e.at <= at] if r else []
    # balance at the start of the 24h window: lets us see a theft split into pieces
    start_balance = max([t.old_balance_origin] + [e.balance_before for e in out_24h])
    usual = [e.amount for e in hist]
    return {
        "has_history": bool(hist),
        "new_recipient": bool(s and r and hist and (s, r) not in store.known_pairs),
        "first_seen_sender": bool(s) and not hist,
        "share_of_balance": t.amount / t.old_balance_origin if t.old_balance_origin > 0 else 0.0,
        "out_1h": len(out_1h),
        "out_24h": len(out_24h),
        "drained_24h": (sum(e.amount for e in out_24h) + t.amount) / start_balance if start_balance > 0 else 0.0,
        "receiver_senders_24h": len({e.sender for e in inbound_24h if e.sender and e.sender != s} | ({s} if s else set())) if r else 0,
        "new_device": bool(s and t.device_id and store.devices.get(s) and t.device_id not in store.devices[s]),
        "new_location": bool(s and t.location and store.locations.get(s) and t.location not in store.locations[s]),
        "amount_vs_usual": t.amount / (sum(usual) / len(usual)) if len(usual) >= 3 else None,
        "night": at.hour < 6,
    }


def rules(t: TransactionInput, f: dict) -> list[Signal]:
    """Explainable rules. Weight = how suspicious the rule is on its own."""
    if t.transaction_type not in OUTGOING:
        return []
    out: list[Signal] = []
    money_out = t.transaction_type in MONEY_OUT
    share = f["share_of_balance"]

    if money_out and share >= 0.7 and f["new_recipient"]:
        out.append(Signal(rule="drain_to_new_recipient", weight=0.72,
                          label=f"Sends {share:.0%} of the balance to an account this sender has never paid before"))
    elif money_out and share >= 0.7 and f["first_seen_sender"]:
        out.append(Signal(rule="drain_no_history", weight=0.35,
                          label=f"Sends {share:.0%} of the balance, and there is no history for this sender"))

    if money_out and f["out_24h"] >= 2 and f["drained_24h"] >= 0.6:
        out.append(Signal(rule="split_drain", weight=0.92,
                          label=f"{f['out_24h'] + 1} transfers in 24 hours have moved {min(f['drained_24h'], 1):.0%} of the account's money (theft split into pieces)"))
    elif money_out and f["out_1h"] >= 3:
        out.append(Signal(rule="velocity", weight=0.45, label=f"{f['out_1h'] + 1} transfers from this account within one hour"))

    if money_out and f["receiver_senders_24h"] >= 4:
        out.append(Signal(rule="mule_fan_in", weight=0.88,
                          label=f"Recipient received money from {f['receiver_senders_24h']} different senders in 24 hours (possible mule account)"))

    if t.transaction_type in ("PAYMENT", "DEBIT") and share >= 0.7 and t.amount >= 20_000 and (f["new_recipient"] or f["first_seen_sender"]):
        # spending most of a SMALL balance at a shop is normal; a large one to an unknown merchant is not
        out.append(Signal(rule="large_payment_new_merchant", weight=0.7 if f["new_recipient"] else 0.3,
                          label=f"Pays {share:.0%} of the balance ({t.amount:,.0f}) to a merchant this customer has never paid before"))

    if f["new_device"] and share >= 0.4:
        out.append(Signal(rule="new_device_high_value", weight=0.6,
                          label=f"New device for this sender, sending {share:.0%} of the balance (possible account takeover / SIM swap)"))
    if f["new_location"] and f["new_recipient"]:
        out.append(Signal(rule="new_location_new_recipient", weight=0.35, label="Sent from a new location to a new recipient"))

    if f["amount_vs_usual"] and f["amount_vs_usual"] >= 5 and money_out:
        out.append(Signal(rule="out_of_pattern_amount", weight=0.4 if f["new_recipient"] else 0.15,
                          label=f"Amount is {f['amount_vs_usual']:.0f}× this sender's usual transaction"))
    if f["night"] and f["new_recipient"] and share >= 0.5 and money_out:
        out.append(Signal(rule="night_new_recipient", weight=0.3, label="Large share sent at night to a new recipient"))
    return out


def combine(probabilities: list[float]) -> float:
    """Noisy-OR: each independent piece of evidence can raise the risk; none can lower it."""
    return 1 - math.prod(1 - p for p in probabilities)
