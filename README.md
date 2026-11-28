# FinTrust AI

Explainable fraud monitoring, financial-access context and business resource-efficiency readiness:
a hackathon prototype built on synthetic data.

| Folder | What | Stack |
|---|---|---|
| [`frontend/`](frontend/) | Web app: Overview, Transaction Monitor, Assess a Profile, Business Efficiency, Model Performance | Next.js 16, TypeScript, Tailwind 4, Recharts |
| [`backend/`](backend/) | API: fraud scoring, review decisions, access and efficiency assessments, metrics | FastAPI, SQLite, scikit-learn |
| `ml/` *(next)* | PaySim training and evaluation that writes `backend/models/` | pandas, scikit-learn, XGBoost, SHAP |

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

- All five screens work end to end.
- Fraud scores come from a **placeholder rule set** until the PaySim model is trained.
- Model Performance shows **placeholder metrics** with a warning banner.
- Country figures are **illustrative** until real Global Findex data is loaded.

See [`backend/README.md`](backend/README.md) for how the trained model and Findex data plug in
without code changes.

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
