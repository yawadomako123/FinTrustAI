"""The full risk engine: ML model (single transaction) + behaviour layer (account history).

    final risk = 1 - (1 - model) x (1 - rule_1) x (1 - rule_2) ...

so a scammer has to fool BOTH the model and every behaviour check. The bands use the
model's own thresholds (chosen on validation data).
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from ..schemas import FraudScore, ScoreReason, Signal, TransactionInput
from . import fraud, network
from .behaviour import OUTGOING, ProfileStore, combine, features, money_flow, rules

STORE = ProfileStore()  # live profiles for the running API (in memory)

CHECKLIST = {
    "drain_to_new_recipient": "Call the sender on their registered number before releasing funds to a new recipient.",
    "split_drain": "Review every transfer from this account in the last 24 hours together, not one by one.",
    "mule_fan_in": "Check the recipient's KYC, account age and all inbound senders; consider freezing it pending review.",
    "new_device_high_value": "Confirm a recent SIM swap or device change with the sender before approving.",
    "velocity": "Check whether the sender recognises all recent transfers.",
    "network_model": "Trace where the recipient's money goes next (pass-through) and who else pays into it.",
}


def assess(t: TransactionInput, store: ProfileStore = STORE, record: bool = True) -> FraudScore:
    at = t.event_time or datetime.now(timezone.utc)
    if at.tzinfo is None:
        at = at.replace(tzinfo=timezone.utc)

    base = fraud.score(t)  # model layer, unchanged
    signals = rules(t, features(t, at, store))

    # Network layer: the AML model reads the account network (who paid whom, when) built so far.
    network_p = None
    flow = money_flow(t)
    nm = network.loaded()
    if nm and flow and t.transaction_type in OUTGOING:
        nf = store.ledger.features(flow[0], flow[1], t.amount, at)
        # The network model judges HISTORY. With no history on either side it is guessing outside what it
        # learned (measured: 86 of 99 firings on brand-new senders were genuine customers), so it stays silent.
        if nf["s_out_prior"] + nf["s_in_prior"] >= 1 or nf["r_in_prior"] >= 2:
            network_p = network.predict(nf)
        if network_p is not None and network_p >= nm.threshold_review:
            strong = network_p >= nm.threshold_high
            signals.append(Signal(rule="network_model", weight=0.85 if strong else 0.5,
                                  label=f"Network model ({network_p:.0%}): this money movement looks like laundering / mule activity "
                                        f"(learned from IBM AML)"))

    behaviour_p = combine([s.weight for s in signals]) if signals else 0.0
    final = min(0.995, combine([base.probability, behaviour_p]))
    review_at, high_at = fraud.thresholds()
    band = "high" if final >= high_at else "review" if final >= review_at else "normal"

    reasons = [ScoreReason(feature=s.rule, label=s.label, direction="raises", weight=s.weight, source="behaviour") for s in signals]
    reasons += base.reasons
    checklist = [CHECKLIST[s.rule] for s in signals if s.rule in CHECKLIST] + base.reviewer_checklist
    if record:
        store.record(t, at)

    return base.model_copy(update={
        "reference": t.reference or "REF-" + uuid.uuid4().hex[:12].upper(),
        "probability": final,
        "model_probability": base.probability,
        "behaviour_probability": behaviour_p,
        "network_probability": network_p,
        "signals": signals,
        "risk_band": band,
        "recommended_action": {"high": "hold", "review": "review", "normal": "allow"}[band],
        "reasons": reasons,
        "reviewer_checklist": list(dict.fromkeys(checklist)),
    })
