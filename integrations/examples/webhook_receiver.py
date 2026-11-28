"""Minimal webhook receiver: what a wallet's server does when FinTrust calls it.

    set FINTRUST_WEBHOOK_SECRET=whsec_...     (shown when the app was created)
    python integrations/examples/webhook_receiver.py --port 9000

Then set the app's webhook URL to http://localhost:9000/fintrust (local testing only; a public FinTrust
server only calls https addresses). Standard library only.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "python"))
from fintrust_client import verify_webhook  # noqa: E402

SECRET = os.environ.get("FINTRUST_WEBHOOK_SECRET", "")
seen: set[str] = set()  # event ids already handled (FinTrust may retry)


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):  # noqa: N802
        raw = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        if not verify_webhook(SECRET, raw, self.headers.get("FinTrust-Signature", "")):
            self.send_response(400); self.end_headers()  # noqa: E702
            print("rejected: bad signature")
            return
        event = json.loads(raw)
        self.send_response(200); self.end_headers()  # noqa: E702  (answer fast; do slow work after)
        if event["id"] in seen:
            return
        seen.add(event["id"])
        d = event["data"]
        if event["type"] == "transaction.flagged":
            act = d["recommended_action"]
            print(f"FLAGGED {d['reference']}: {d['risk_band']} risk ({d['probability']:.0%}) -> "
                  f"{'pause the payment' if act == 'hold' else 'let it through, queue for review'}")
            for reason in d["reasons"][:3]:
                print(f"   - {reason}")
        elif event["type"] == "transaction.reviewed":
            print(f"REVIEWED {d['reference']}: reviewer chose {d['decision']} -> {d['action'].replace('_', ' ')}")
        else:
            print(f"{event['type']}: {d}")

    def log_message(self, *_):  # keep the console quiet
        pass


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=9000)
    a = ap.parse_args()
    if not SECRET:
        sys.exit("Set FINTRUST_WEBHOOK_SECRET first.")
    print(f"Listening on http://localhost:{a.port}/fintrust")
    HTTPServer(("127.0.0.1", a.port), Handler).serve_forever()
