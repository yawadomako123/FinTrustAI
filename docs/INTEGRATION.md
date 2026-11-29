# Connecting an app to FinTrust (Integration API v1)

For a wallet, bank or payment gateway that wants FinTrust to check its payments.
Full field-by-field reference: `<your FinTrust URL>/docs` (section **Integration API (v1)**).

## How it works

```
Your server                                   FinTrust
-----------                                   --------
payment starts  ── POST /v1/score ──────────▶  model + behaviour + network checks (~15 ms)
                ◀─ risk_band, allow/review/hold, reasons
hold or review the payment
                ◀─ webhook transaction.flagged ─  (review / high risk only)
                ◀─ webhook transaction.reviewed ─ (a FinTrust reviewer cleared or held it)
release / keep holding
customer complains / payment confirmed
                ── POST /v1/transactions/{id}/outcome ─▶  live accuracy + training data
```

FinTrust **recommends**; your system decides what to do with the money.

## 1. Get an API key

Dashboard → **Integrations** → **Connect an app**. You get:
- an **API key** (`ft_live_…`), shown once. FinTrust stores only its SHA-256 fingerprint.
  Keep it on your server: never in a mobile app or web page.
- a **webhook secret** (`whsec_…`) to check webhook signatures.

Rotate or revoke the key on the same page (Settings tab). Rotating stops the old key immediately.

## 2. Score each payment before moving the money

```bash
curl -X POST $FINTRUST_URL/v1/score \
  -H "Authorization: Bearer $FINTRUST_API_KEY" -H "Content-Type: application/json" \
  -d '{"reference":"PAY-0001","transaction_type":"TRANSFER","amount":2500,"step":1,
       "old_balance_origin":2600,"new_balance_origin":100,
       "old_balance_destination":0,"new_balance_destination":2500,
       "name_origin":"C12345","name_destination":"C67890",
       "channel":"app","device_id":"dev-abc","location":"Accra"}'
```

Answer (shortened):

```json
{ "transaction_id": "TX-1A2B3C4D5E", "reference": "PAY-0001",
  "risk_band": "high", "recommended_action": "hold", "probability": 0.97,
  "reasons": [{ "label": "Sends 96% of the balance to a new recipient", "direction": "raises", "source": "behaviour" }],
  "reviewer_checklist": ["Call the sender on their registered number before releasing funds to a new recipient."] }
```

| `recommended_action` | Suggested handling |
|---|---|
| `allow` | Let it through. |
| `review` | Let it through and queue it for a check, or ask the customer to confirm. |
| `hold` | Pause it and wait for `transaction.reviewed` (or your own team's decision). |

**Fields that make it smarter.** `name_origin`, `name_destination`, `device_id`, `location` and
`event_time` let the behaviour checks see the account's history: draining in pieces, many victims
paying one account, a new phone sending a large amount. Use stable IDs (they can be hashed).
Each app's history is kept separately.

**Safe retries.** Always send your own `reference`. Sending the same reference again returns the first
result (header `Idempotent-Replayed: true`); it is never scored or alerted twice.

**Batches.** `POST /v1/score/batch` with `{"transactions": [...]}`, up to 200, scored in order.

**Limits.** 600 transactions per minute per key by default (`FINTRUST_RATE_LIMIT`). Above it you get
`429` with `Retry-After`. Both client libraries retry automatically.

## 3. Receive alerts (webhooks)

Set a webhook URL for the app (must be `https://` on a public FinTrust server). FinTrust POSTs JSON:

```json
{ "id": "evt_…", "type": "transaction.flagged", "created_at": "2026-11-28T21:00:00Z",
  "data": { "transaction_id": "TX-…", "reference": "PAY-0001", "risk_band": "high",
            "recommended_action": "hold", "probability": 0.97, "reasons": ["…"], "signals": ["drain_to_new_recipient"],
            "transaction": { … } } }
```

| Event | When | `data` |
|---|---|---|
| `transaction.flagged` | A payment is review or high risk (choose "high only" in Settings) | reference, risk_band, recommended_action, reasons |
| `transaction.reviewed` | A FinTrust reviewer clears, holds or escalates it | reference, decision, `action`: `release` or `keep_holding` |
| `test.ping` | You press **Send test event** | message |

**Check the signature on every webhook.** Header `FinTrust-Signature: t=<unix time>,v1=<hex>`, where
`v1 = HMAC-SHA256(webhook_secret, "<t>.<raw body>")`. Reject it if it doesn't match or `t` is more than
5 minutes old. Both client libraries include `verify_webhook` / `verifyWebhook`.

Answer `2xx` quickly and do slow work afterwards. Failed deliveries are retried 3 times (0 s, 1 s, 3 s)
and every attempt appears in the dashboard's delivery log. Events can arrive more than once: use the
event `id` to ignore repeats.

No server for webhooks yet? Choose **Built-in test receiver** when connecting the app; the dashboard
then shows exactly what your server would receive, with the signature checked. Or poll
`GET /v1/alerts` for flagged payments still waiting for a decision.

## 4. Report what really happened

```bash
curl -X POST $FINTRUST_URL/v1/transactions/TX-1A2B3C4D5E/outcome \
  -H "Authorization: Bearer $FINTRUST_API_KEY" -H "Content-Type: application/json" \
  -d '{"outcome":"fraud","note":"customer reported it on 28 Nov"}'
```

`outcome` is `fraud` or `genuine`. These confirmed labels show up per app on the dashboard, let you
measure live precision, and are the training data for the next model.

## Client libraries and examples (no dependencies)

| File | What it is |
|---|---|
| [`integrations/python/fintrust_client.py`](../integrations/python/fintrust_client.py) | Python client + `verify_webhook` (standard library only) |
| [`integrations/js/fintrust-client.mjs`](../integrations/js/fintrust-client.mjs) | JavaScript client + `verifyWebhook` (Node 18+, Deno, Bun) |
| [`integrations/examples/wallet_simulator.py`](../integrations/examples/wallet_simulator.py) | A pretend wallet sending everyday payments mixed with scams |
| [`integrations/examples/webhook_receiver.py`](../integrations/examples/webhook_receiver.py) | A minimal receiver that checks signatures and acts on events |

Try the whole loop locally:

```powershell
$env:FINTRUST_API_KEY = "ft_live_..."      # from Integrations -> Connect an app
python integrations/examples/wallet_simulator.py --count 60
```

Then open **Integrations** in the dashboard: the payments, open alerts and webhook deliveries appear.

## Security summary

- API keys: random 240-bit, stored as SHA-256 only, shown once, rotatable, revocable.
- Each app sees only its own transactions; behaviour history is kept per app.
- Webhooks are HMAC-SHA256 signed with a per-app secret and timestamped (replay protection).
- On public servers set `FINTRUST_BLOCK_PRIVATE_WEBHOOKS=1`: webhooks then go only to public https
  addresses, so the API can't be used to reach internal networks.
- Set `FINTRUST_ADMIN_TOKEN` on public servers: managing apps then needs that token (the dashboard
  asks for it once per browser tab).
- Rate limit per key.

## Known limits (prototype)

- Connected apps, keys, transactions, outcomes and webhook logs are stored in PostgreSQL on the hosted
  API and survive restarts. The hosted database is on Render's free plan (expires 29 Dec 2026, no backups).
- **Behaviour history** (each account's recent transfers, devices, recipients) and rate-limit counters
  live in memory: after the API restarts, the behaviour checks start learning each account again.
  Several servers would also need a shared store such as Redis.
- The workspace (your transactions, stats, decisions, connected systems) is protected by one shared
  admin token. Real use needs per-person sign-in and roles (reviewer, admin) through your organisation's
  identity provider. The sandbox, Test on your data, Red Team and Model Performance are open to anyone
  with the link and never store anything.
