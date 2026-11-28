# FinTrust AI — API (FastAPI)

```powershell
cd backend
py -3.11 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m uvicorn app.main:app --reload --port 8000
```

Interactive docs: http://localhost:8000/docs. Tests: `.venv\Scripts\python -m pytest -q`

Point the web app at it with `frontend/.env.local`:

```
NEXT_PUBLIC_API_URL=http://localhost:8000
```

## Endpoints

| Method | Path | What it does |
|---|---|---|
| GET | `/api/health` | Status and which model version is loaded |
| GET | `/api/overview` | Totals from the database |
| POST | `/api/fraud/score` | Validates, scores, stores the transaction, returns score + reasons + checklist |
| GET | `/api/transactions?limit=&band=` | Recent scored transactions |
| GET | `/api/transactions/{id}` | One transaction with its review decision |
| POST | `/api/transactions/{id}/review` | Record `cleared` / `held` / `escalated` (simulated action) |
| GET | `/api/access/countries` | Country indicators (Findex-shaped) |
| POST | `/api/access/assess` | Access-readiness factors + country context |
| POST | `/api/business/efficiency-assess` | Resource-efficiency readiness profile |
| GET | `/api/model/metrics` | Evaluation metrics for the Model Performance screen |

## Plugging in the trained model (no code changes)

Drop these files into `backend/models/` and restart:

| File | Contents |
|---|---|
| `model.joblib` | Fitted classifier or pipeline with `predict_proba`, trained on `app/services/features.build_features(...)` output |
| `model_meta.json` | `{"version": "xgb-2026-12-01", "threshold_review": 0.3, "threshold_high": 0.7}` |
| `metrics.json` | Same shape as the placeholder in `app/services/metrics.py` |

Until they exist, the API uses a transparent rule-based placeholder (`demo-rules-0.1 (placeholder)`),
and the metrics endpoint returns `status: "placeholder"`, which makes the UI show a warning banner.
**Training must use `build_features` from `app/services/features.py`** so the features at training
time and at scoring time are identical.

Global Findex data: `backend/data/findex.json` holds real World Bank Global Findex values. Refresh it with
`python ml/src/fetch_findex.py` (World Bank data API, source 28, no key needed). If the file is missing,
the API falls back to illustrative placeholder values marked as such.

## Data and privacy

- SQLite at `backend/data/fintrust.db` (git-ignored). It stores scored synthetic transactions, review decisions and an audit log.
- Profile and business assessments are **not** stored; only an audit event (kind, country, sector) is logged.
- Nothing here connects to a real bank or mobile-money system. "Hold" is a recorded recommendation.
