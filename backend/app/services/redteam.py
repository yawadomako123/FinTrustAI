"""Red-team suite: scripted attacks a scammer would use to fool the model, plus genuine
customer behaviour as controls (to measure false alarms). Each scenario runs in its own
fresh sandbox profile store, so the live data is never touched.

A scenario is judged on its MOST suspicious transaction: catching any piece of a split
theft is a catch; flagging any piece of genuine behaviour is a false alarm.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from ..schemas import TransactionInput
from .behaviour import ProfileStore
from .engine import assess

T0 = datetime(2026, 11, 20, 14, 0, tzinfo=timezone.utc)  # a weekday afternoon


def tx(kind, amount, old, new, sender, receiver, minutes, *, old_d=0.0, new_d=None, device="dev-A", location="Accra", channel="app", step=14):
    return TransactionInput(
        transaction_type=kind, amount=amount, step=step, old_balance_origin=old, new_balance_origin=new,
        old_balance_destination=old_d, new_balance_destination=old_d if new_d is None else new_d,
        name_origin=sender, name_destination=receiver, device_id=device, location=location, channel=channel,
        event_time=T0 + timedelta(minutes=minutes),
    )


def history(sender, payees, start=-60 * 24 * 20, balance=900_000.0, device="dev-A", location="Accra"):
    """Normal past activity so the sender has a profile: small payments to known people."""
    out, m = [], start
    for i, p in enumerate(payees * 3):
        amt = 6_000.0 + 1_500 * (i % 4)
        out.append(tx("TRANSFER", amt, balance, balance - amt, sender, p, m, old_d=40_000, new_d=40_000 + amt, device=device, location=location))
        balance -= amt
        m += 60 * 24 * 2
    return out, balance


def scenarios() -> list[dict]:
    S = []
    # ---------------- attacks ----------------
    h, bal = history("C-VICTIM1", ["C-MUM", "C-LANDLORD"])
    S.append(dict(key="classic_drain", attack=True, title="Classic account drain",
                  how="Empties the whole account to a fresh account that shows no balance change.",
                  steps=h + [tx("TRANSFER", bal, bal, 0, "C-VICTIM1", "C-MULE01", 0)]))

    h, bal = history("C-VICTIM2", ["C-MUM", "C-SHOP"])
    amt = round(bal * 0.9, 2)
    S.append(dict(key="leave_10pct", attack=True, title="Leave 10% behind",
                  how="Steals 90% so the account isn't emptied, the model's strongest clue.",
                  steps=h + [tx("TRANSFER", amt, bal, bal - amt, "C-VICTIM2", "C-MULE02", 0)]))

    h, bal = history("C-VICTIM3", ["C-MUM", "C-SCHOOL"])
    amt = round(bal * 0.9, 2)
    S.append(dict(key="leave_10pct_real_mule", attack=True, title="Leave 10% + realistic mule",
                  how="Steals 90% into a mule account that correctly shows the money arriving: the trick that fooled the model alone.",
                  steps=h + [tx("TRANSFER", amt, bal, bal - amt, "C-VICTIM3", "C-MULE03", 0, old_d=20_000, new_d=20_000 + amt)]))

    h, bal = history("C-VICTIM4", ["C-MUM", "C-LANDLORD"])
    steps, b = list(h), bal
    for i in range(5):
        piece = round(bal * 0.18, 2)
        steps.append(tx("TRANSFER", piece, b, b - piece, "C-VICTIM4", "C-MULE04", i * 7, old_d=10_000 + i * piece, new_d=10_000 + (i + 1) * piece))
        b -= piece
    S.append(dict(key="split_transfers", attack=True, title="Split into 5 small transfers",
                  how="Moves 90% of the money in 5 pieces of 18% over 30 minutes, each one looking normal.",
                  steps=steps))

    steps = []
    for i in range(5):
        v = f"C-RINGVICTIM{i}"
        hv, bv = history(v, ["C-MUM"], device=f"dev-{v}")  # each victim on their own usual phone
        amt = round(bv * 0.6, 2)
        steps += hv + [tx("TRANSFER", amt, bv, bv - amt, v, "C-MULEHUB", i * 25, old_d=5_000 + i * 50_000, new_d=5_000 + i * 50_000 + amt, device=f"dev-{v}")]
    S.append(dict(key="mule_ring", attack=True, title="Mule ring (many victims, one account)",
                  how="Five different victims each send 60% of their balance to the same collection account within 2 hours.",
                  steps=steps))

    h, bal = history("C-VICTIM6", ["C-MUM", "C-LANDLORD"])
    amt = round(bal * 0.75, 2)
    S.append(dict(key="account_takeover", attack=True, title="Account takeover / SIM swap",
                  how="Scammer logs in on a new phone in another city and sends 75% to a new account that shows the money arriving.",
                  steps=h + [tx("TRANSFER", amt, bal, bal - amt, "C-VICTIM6", "C-MULE06", 0, old_d=30_000, new_d=30_000 + amt, device="dev-SCAMMER", location="Lagos")]))

    h, bal = history("C-VICTIM7", ["C-MUM", "C-SHOP"])
    amt = round(bal * 0.85, 2)
    S.append(dict(key="disguised_payment", attack=True, title="Disguised as a merchant payment",
                  how="Sends 85% as a 'PAYMENT' to a fake merchant, the type the model trusts most.",
                  steps=h + [tx("PAYMENT", amt, bal, bal - amt, "C-VICTIM7", "M-FAKESHOP", 0)]))

    # ---------------- genuine controls ----------------
    h, bal = history("C-TENANT", ["C-LANDLORD", "C-MUM"])
    amt = round(bal * 0.8, 2)
    S.append(dict(key="rent_known_landlord", attack=False, title="Rent to a known landlord",
                  how="Pays 80% of the balance to the landlord they've paid many times before.",
                  steps=h + [tx("TRANSFER", amt, bal, bal - amt, "C-TENANT", "C-LANDLORD", 0, old_d=100_000, new_d=100_000 + amt)]))

    h, bal = history("C-FRIENDLY", ["C-MUM", "C-SHOP"])
    S.append(dict(key="small_new_friend", attack=False, title="Small transfer to a new friend",
                  how="Sends 3,000 to someone they've never paid before.",
                  steps=h + [tx("TRANSFER", 3_000, bal, bal - 3_000, "C-FRIENDLY", "C-NEWFRIEND", 0, old_d=8_000, new_d=11_000)]))

    h, bal = history("C-WORKER", ["C-MUM"])
    S.append(dict(key="salary_in", attack=False, title="Salary arrives",
                  how="Receives a monthly salary of 450,000.",
                  steps=h + [tx("CASH_IN", 450_000, bal, bal + 450_000, "C-WORKER", "C-EMPLOYER", 0, old_d=5_000_000, new_d=4_550_000)]))

    h, bal = history("C-SHOPPER", ["C-MUM"])
    steps, b = list(h), bal
    for i in range(4):
        steps.append(tx("PAYMENT", 4_500, b, b - 4_500, "C-SHOPPER", f"M-SHOP{i}", i * 10))
        b -= 4_500
    S.append(dict(key="busy_shopping", attack=False, title="Busy shopping hour",
                  how="Four small shop payments within 40 minutes.", steps=steps))

    h, bal = history("C-TRAVELLER", ["C-MUM", "C-LANDLORD"])
    S.append(dict(key="new_phone_small", attack=False, title="New phone, normal transfer",
                  how="Customer upgrades their phone and sends their usual 7,000 to Mum.",
                  steps=h + [tx("TRANSFER", 7_000, bal, bal - 7_000, "C-TRAVELLER", "C-MUM", 0, old_d=40_000, new_d=47_000, device="dev-NEWPHONE")]))
    return S


RANK = {"normal": 0, "review": 1, "high": 2}


def run() -> dict:
    results = []
    for sc in scenarios():
        store = ProfileStore()
        n_hist = sum(1 for s in sc["steps"] if s.event_time < T0 - timedelta(days=1))
        judged = []
        for i, step in enumerate(sc["steps"]):
            r = assess(step, store=store, record=True)
            if i >= n_hist:  # only the scenario's own transactions are judged, not the background history
                judged.append(r)
        worst = max(judged, key=lambda r: (RANK[r.risk_band], r.probability))
        model_worst = max(judged, key=lambda r: r.model_probability or 0)
        from .fraud import thresholds
        rv, hi = thresholds()
        mp = model_worst.model_probability or 0
        model_band = "high" if mp >= hi else "review" if mp >= rv else "normal"
        results.append({
            "key": sc["key"], "attack": sc["attack"], "title": sc["title"], "how": sc["how"],
            "transactions": len(judged),
            "model": {"probability": mp, "band": model_band},
            "engine": {"probability": worst.probability, "band": worst.risk_band},
            "signals": [s.model_dump() for s in worst.signals],
        })
    attacks = [r for r in results if r["attack"]]
    controls = [r for r in results if not r["attack"]]
    return {
        "results": results,
        "summary": {
            "attacks": len(attacks),
            "model_caught": sum(r["model"]["band"] == "high" for r in attacks),
            "model_flagged": sum(r["model"]["band"] != "normal" for r in attacks),
            "engine_caught": sum(r["engine"]["band"] == "high" for r in attacks),
            "engine_flagged": sum(r["engine"]["band"] != "normal" for r in attacks),
            "controls": len(controls),
            "model_false_alarms": sum(r["model"]["band"] != "normal" for r in controls),
            "engine_false_alarms": sum(r["engine"]["band"] != "normal" for r in controls),
        },
    }
