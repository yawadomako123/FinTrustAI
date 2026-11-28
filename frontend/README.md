# FinTrust AI — web app

Next.js 16 + TypeScript + Tailwind 4 + Recharts.

```bash
npm install
npm run dev        # http://localhost:3000
```

## Screens

| Route | Screen |
|---|---|
| `/` | Overview: live totals, fraud-score strip, latest alerts, Findex snapshot |
| `/monitor` | Transaction Monitor: simulated stream, filters, explanation drawer, reviewer checklist, decisions, manual scoring form |
| `/assess` | Assess a Profile: individual / small business readiness, Findex country context, country comparison |
| `/business` | Business Efficiency: reported practices → readiness profile + recommendations |
| `/performance` | Model Performance: metrics, confusion matrix, threshold explorer, model comparison, limitations |

## Demo mode vs live API

With no environment variable set, the app runs on built-in demo data (`lib/mock/`):

- `scoring.ts`: a transparent placeholder fraud scorer (rules, not ML).
- `simulator.ts`: a seeded PaySim-style transaction stream, the same every run.
- `findex.ts`: **illustrative** country values. Replace them with real Global Findex data.
- `metrics.ts`: **placeholder** model metrics (the screen shows a warning banner).
- `assess.ts`: the access-readiness and efficiency scoring rules.

To use the FastAPI backend, copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_API_URL`.
All calls go through `lib/api.ts`. The request and response shapes it expects are in `lib/types.ts`,
and the backend's Pydantic schemas should mirror them:

```
GET  /api/health
POST /api/fraud/score
GET  /api/access/countries
POST /api/access/assess
POST /api/business/efficiency-assess
GET  /api/model/metrics      # contents of ml/reports/metrics.json, status: "trained"
```

When the trained model is ready, the backend returns `status: "trained"` from `/api/model/metrics`
and the placeholder banner disappears.
