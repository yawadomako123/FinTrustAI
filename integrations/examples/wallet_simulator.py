"""A pretend mobile-money wallet that sends its payments to FinTrust before moving the money.

It sends ordinary customer payments mixed with a few scams (an account drain, a theft split into
small transfers, a mule account collecting from many victims) and shows what FinTrust decided.

    set FINTRUST_API_KEY=ft_live_...          (from the dashboard: Integrations -> Connect an app)
    python integrations/examples/wallet_simulator.py --base-url http://127.0.0.1:8000 --count 60
"""
from __future__ import annotations

import argparse
import os
import random
import sys
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "python"))
from fintrust_client import FinTrust, FinTrustError  # noqa: E402

ACTION_ICON = {"allow": "  allow", "review": "? review", "hold": "! HOLD"}


def tx(kind: str, amount: float, sender: str, receiver: str, balance: float, step: int, **extra) -> dict:
    out = kind in {"TRANSFER", "CASH_OUT", "PAYMENT", "DEBIT"}
    new_bal = max(balance - amount, 0.0) if out else balance + amount
    return {"reference": "WAL-" + uuid.uuid4().hex[:10].upper(), "transaction_type": kind, "amount": round(amount, 2),
            "step": step, "old_balance_origin": round(balance, 2), "new_balance_origin": round(new_bal, 2),
            "old_balance_destination": 0.0, "new_balance_destination": 0.0,
            "name_origin": sender, "name_destination": receiver, "channel": "app", **extra}


def normal_payment(rng: random.Random, step: int) -> tuple[str, dict]:
    c = f"C{rng.randint(1000, 1060)}"
    bal = rng.uniform(2_000, 60_000)
    kind = rng.choice(["PAYMENT", "PAYMENT", "PAYMENT", "TRANSFER", "CASH_IN"])
    amt = rng.uniform(20, 900) if kind == "PAYMENT" else rng.uniform(100, 3_000)
    dest = f"M{rng.randint(1, 40)}" if kind == "PAYMENT" else f"C{rng.randint(2000, 2050)}"
    return "everyday", tx(kind, amt, c, dest, bal, step, device_id=f"dev-{c}", location="Accra")


def scams(rng: random.Random, step: int) -> list[tuple[str, dict]]:
    victim, bal = f"C{rng.randint(5000, 5999)}", rng.uniform(80_000, 400_000)
    mule = f"C{rng.randint(9000, 9999)}"
    out = [("scam: account drain", tx("TRANSFER", bal, victim, mule, bal, step, device_id="dev-unknown", location="Lagos"))]
    v2, b2 = f"C{rng.randint(6000, 6999)}", rng.uniform(50_000, 120_000)
    for i in range(4):  # theft split into small transfers so each one looks harmless
        b_now = b2 * (1 - i / 4)
        out.append(("scam: split theft", tx("TRANSFER", b2 / 4, v2, mule, b_now, step, device_id=f"dev-{v2}", location="Accra")))
    for i in range(3):  # many victims paying the same mule
        v = f"C{rng.randint(7000, 7999)}"
        out.append(("scam: mule collecting", tx("TRANSFER", rng.uniform(3_000, 9_000), v, mule, rng.uniform(9_000, 20_000), step)))
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default=os.environ.get("FINTRUST_URL", "http://127.0.0.1:8000"))
    ap.add_argument("--api-key", default=os.environ.get("FINTRUST_API_KEY"))
    ap.add_argument("--count", type=int, default=60, help="everyday payments to send")
    ap.add_argument("--seed", type=int, default=7)
    a = ap.parse_args()
    if not a.api_key:
        sys.exit("Set FINTRUST_API_KEY (create one on the dashboard's Integrations page).")

    ft = FinTrust(a.api_key, a.base_url)
    try:
        print(f"Connected as: {ft.me()['name']}\n")
    except FinTrustError as e:
        sys.exit(str(e))

    rng = random.Random(a.seed)
    stream = [normal_payment(rng, 1 + i // 10) for i in range(a.count)]
    for s in scams(rng, 3):
        stream.insert(rng.randint(len(stream) // 3, len(stream)), s)

    tally = {"allow": 0, "review": 0, "hold": 0}
    false_alarms = 0
    scheme: dict[str, list[bool]] = {}  # scam -> was each of its transfers flagged, in order
    for label, t in stream:
        r = ft.score(t)
        act = r["recommended_action"]
        tally[act] += 1
        is_scam = label.startswith("scam")
        flagged = act != "allow"
        if is_scam:
            scheme.setdefault(label, []).append(flagged)
        false_alarms += (not is_scam) and flagged
        if is_scam or flagged:
            why = next((x["label"] for x in r["reasons"] if x["direction"] == "raises"), "")
            print(f"{ACTION_ICON[act]:<9} {t['transaction_type']:<9} {t['amount']:>12,.2f}  [{label}]  {why[:70]}")

    scams_sent = sum(lbl.startswith("scam") for lbl, _ in stream)
    print(f"\nSent {len(stream)} payments: {tally['allow']} allowed, {tally['review']} sent to review, {tally['hold']} held.")
    print(f"Everyday payments wrongly flagged: {false_alarms} of {len(stream) - scams_sent}.")
    for label, flags in scheme.items():
        first = next((i + 1 for i, f in enumerate(flags) if f), None)
        when = ("NOT caught" if first is None else "caught on its first transfer" if first == 1
                else f"caught from transfer {first} of {len(flags)}, once the pattern appeared")
        print(f"  {label[6:]:<16} {when}")
    print("Open the dashboard's Integrations page to see these, the alerts and the webhook deliveries.")


if __name__ == "__main__":
    main()
