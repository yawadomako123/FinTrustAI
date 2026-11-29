# FinTrust AI

Explainable fraud monitoring, financial-access context and business resource-efficiency readiness:
a hackathon prototype built on synthetic data.

**Live demo:** https://fin-trust-ai-silk.vercel.app · API: https://fintrust-api-cvk8.onrender.com/docs
(free hosting: the API sleeps when idle, so the first load can take about a minute).

| Folder | What | Stack |
|---|---|---|
| [`frontend/`](frontend/) | Web app: Overview, Transaction Monitor, Assess a Profile, Business Efficiency, Model Performance, Red Team, Integrations | Next.js 16, TypeScript, Tailwind 4, Recharts |
| [`backend/`](backend/) | API: fraud scoring, review decisions, access and efficiency assessments, metrics, and the **Integration API** (`/v1`) other apps call | FastAPI, PostgreSQL (SQLite locally), scikit-learn |
| [`integrations/`](integrations/) | Python and JavaScript clients, a wallet simulator and a webhook receiver for apps connecting to FinTrust | standard library only |
| [`ml/`](ml/) | Training and evaluation (PaySim, IBM AML, benchmarks) that writes `backend/models/`; runs on Kaggle | pandas, scikit-learn, XGBoost |

## Run it locally

**1. API** (Python 3.11)

```powershell
cd backend
py -3.11 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m uvicorn app.main:app --reload --port 8000
```

**2. Web app** (Node 20+)

```powershell
cd frontend
npm install
copy .env.example .env.local   # then uncomment NEXT_PUBLIC_API_URL
npm run dev
```

Open http://localhost:3000. Without `NEXT_PUBLIC_API_URL`, the web app runs on built-in demo data,
so frontend and design work doesn't need the API running.

## Current status

- All screens work end to end.
- Fraud scores come from the **trained PaySim model** (`backend/models/`, trained on Kaggle).
- Model Performance shows the **real evaluation results** from the held-out test set.
- Transaction Monitor has a **replay mode** that streams real unseen PaySim test transactions and marks each decision right or wrong.
- **Other apps can connect** through the Integration API: API keys, scoring before the money moves, signed webhooks, outcome reporting. See [`docs/INTEGRATION.md`](docs/INTEGRATION.md).
- Country figures are **real World Bank Global Findex data** (15 countries, mostly the 2024 survey), fetched by `ml/src/fetch_findex.py`.

See [`backend/README.md`](backend/README.md) for how the trained model and Findex data plug in
without code changes.

**How to check the models yourself** (replay, red team, unseen-data test on Kaggle, automated tests):
see [`docs/TESTING.md`](docs/TESTING.md). Latest results on unseen transactions: [`docs/RESULTS.md`](docs/RESULTS.md). Demo script: [`docs/DEMO.md`](docs/DEMO.md). Put it online: [`docs/DEPLOY.md`](docs/DEPLOY.md). Connect another app: [`docs/INTEGRATION.md`](docs/INTEGRATION.md). **What to do next: [`docs/NEXT_STEPS.md`](docs/NEXT_STEPS.md). Submitting: [`docs/SUBMISSION.md`](docs/SUBMISSION.md).**

## Working together without merge conflicts

- Claim a job on the team task board before you start, and only edit the files listed on your job.
- One branch per job (`f3-monitor`, `design-overview`, …). Pull `main` before you start and before you open a PR.
- Shared files need a heads-up in the team chat first: `frontend/lib/types.ts`, `backend/app/schemas.py`
  (these two must always match), `frontend/app/globals.css` (design tokens), `package.json`, `requirements.txt`.
- Small pull requests, reviewed by one teammate, merged often.

### Where design changes go

- Colours, fonts and dark mode: `frontend/app/globals.css` (CSS variables used as Tailwind colours like `bg-panel` and `text-brand`).
- Shared UI pieces (cards, badges, buttons, toggles): `frontend/components/ui.tsx`.
- Each screen: `frontend/app/<screen>/page.tsx`. The Overview is `frontend/app/page.tsx`.

## Data and honesty rules

- Synthetic data only: no real people's financial details.
- Raw datasets are never committed (see `.gitignore`).
- "Hold" and "block" are recorded recommendations. Nothing connects to a real bank or mobile-money system.
- Synthetic-data results are not claimed to equal real-world accuracy.
