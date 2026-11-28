# How to check FinTrust AI yourself

Latest results: [RESULTS.md](RESULTS.md). Demo script: [DEMO.md](DEMO.md). Put it online: [DEPLOY.md](DEPLOY.md). Connect another app: [INTEGRATION.md](INTEGRATION.md).

Every number we quote can be reproduced. Pick the check that matches the question.

| Question | How to check | Time | Needs installs? |
|---|---|---|---|
| Does the whole app work? | Run the API + web app, open each screen | 5 min | Yes (local) |
| Does it catch real fraud it never saw? | **Replay mode** on the Transaction Monitor | 5 min | Yes (local) |
| Can a scammer fool it? | **Red Team** page → *Run attack suite* | 1 min | Yes (local) |
| How good are the models on unseen data? | Kaggle notebook `evaluate_unseen_on_kaggle.ipynb` | 25 min | **No** (Kaggle) |
| Is the code correct? | `pytest` | 1 min | Yes (local) |
| Score one transaction by hand | API docs page → `POST /api/fraud/score` | 2 min | Yes (local) |

## 1. Run it locally

```powershell
cd backend
py -3.11 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

```powershell
cd frontend
npm install
copy .env.example .env.local   # uncomment NEXT_PUBLIC_API_URL=http://localhost:8000
npm run dev
```

Open http://localhost:3000. The sidebar should say **Connected to FinTrust API**, and
http://localhost:8000/api/health should show `"model_loaded": true` and a `network_model` version.

## 2. Replay real, unseen transactions (Transaction Monitor)

Uses `backend/data/paysim_replay.json` (2,000 held-out PaySim rows, included in the repo). To make a
fresh one, run `ml/notebooks/make_replay_on_kaggle.ipynb` on Kaggle (attach `ealaxi/paysim1`, Run All,
download `paysim_replay.json`, put it in `backend/data/`, restart the API).

Then go to **Transaction Monitor → Replay real test data → speed Turbo**. Each transaction shows
✓ or ✗ against the true answer; **Model mistakes** lists only the errors.

## 3. Attack it (Red Team page)

Click **Run attack suite**. It runs 7 scam tricks (leave 10% behind, split theft, mule ring, SIM swap…)
and 5 genuine-customer patterns in a sandbox, comparing *model alone* vs *full engine*.
Click a row to see which checks fired.

## 4. Test on unseen data without installing anything (Kaggle)

1. Open `https://www.kaggle.com/kernels/welcome?src=https://github.com/yawadomako123/FinTrustAI/blob/main/ml/notebooks/evaluate_unseen_on_kaggle.ipynb`
2. **Settings → Internet: On**. **+ Add Input**: `ealaxi/paysim1` and `ealtman2019/ibm-transactions-for-anti-money-laundering-aml`.
3. **Run All**. The last lines print the results; `unseen_report.json` appears in the Output panel.

What it tests:

- **PaySim, fresh sample.** 50,000 transactions from the held-out final period, at the real fraud rate,
  excluding the replay set. Scored by the ML model alone **and** by the full engine, so you can see
  whether the extra layers made it smarter.
- **IBM LI-Small.** A different laundering dataset the network model never saw (it trained on HI-Small).

Change `--paysim-rows` or `--seed` in the notebook to test a different random sample.

## 5. Run the automated tests

```powershell
cd backend
.venv\Scripts\python -m pytest -q
```

They cover input validation, the API, model loading, review decisions, replay, the behaviour engine
(e.g. a theft split into pieces is caught), the red team (no false alarms on genuine customers), and a
check that the network model's training features match its live features exactly.

## How to read the numbers

- **Recall**: share of real fraud caught. **Precision**: share of alerts that were real fraud.
- **False-alarm rate**: share of genuine customers wrongly flagged. Multiply by daily volume to see
  how many customers would be inconvenienced.
- **Accuracy is misleading** for fraud: a system that never flags anything is >99% "accurate".
- PaySim is synthetic and easier than real life; the real credit-card benchmark (Model Performance page)
  is the more realistic figure.
