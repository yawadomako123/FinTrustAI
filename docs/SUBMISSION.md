# Submission pack

Everything needed to submit FinTrust AI, in one place. Copy the text blocks into the submission form.
Checked against the build plan's "What the judges should be able to do" on the live site, 29 Nov 2026.

## Links

| What | Link |
|---|---|
| Live app | https://fin-trust-ai-silk.vercel.app |
| API (interactive docs) | https://fintrust-api-cvk8.onrender.com/docs |
| Source code | https://github.com/yawadomako123/FinTrustAI |
| Results on unseen data | [docs/RESULTS.md](RESULTS.md) |
| How to check it yourself | [docs/TESTING.md](TESTING.md) |

> The free API sleeps when idle: the first visit can take about a minute. Open the link 5 minutes
> before judging starts. Do **not** share `fin-trust-ai.vercel.app` (without `-silk`): that is someone else's site.

## Project name and tagline

**FinTrust AI**: explainable fraud protection for mobile money, with financial-access and
business-readiness insight.

## Short description (about 50 words)

FinTrust AI checks every mobile-money payment before the money moves and tells a human reviewer, in
plain language, whether to allow, review or hold it, and why. It combines a trained fraud model with
account-behaviour checks that catch scammers' evasion tricks, and adds World Bank Findex
financial-access context and a business resource-efficiency profile.

## Longer description (about 200 words)

Mobile money is how hundreds of millions of people bank, and scams can empty an account in minutes.
FinTrust AI scores each payment in about 15 ms with three layers: a model trained on the PaySim
mobile-money dataset, behaviour checks on each account's recent history (draining in small pieces, many
victims paying one account, a new phone sending a large sum), and a money-laundering network model
trained on IBM's AML dataset. Every alert explains itself and lists what a reviewer should check.
FinTrust recommends; a person decides. Nothing is blocked automatically.

On 50,000 transactions the model never saw, it caught 98.9% of fraud with zero false alarms. When we
attacked it with seven known evasion tricks, the model alone caught 2; with the behaviour layer, all 7,
with no false alarms on genuine customers. We publish where it is weaker too.

FinTrust is built for a bank's own team: they connect their systems through an API (keys, signed webhooks,
outcome reporting), watch their own transactions in a private workspace, and can first test the model on
their own historical data by uploading a CSV, which is scored and never stored. The same platform shows country financial-access context
from World Bank Global Findex and a transparent resource-efficiency readiness profile for small
businesses, both clearly labelled as decision support, not credit or environmental ratings.

## How it was built

Next.js 16 + TypeScript + Tailwind (Vercel) · FastAPI + scikit-learn (Render) · PostgreSQL ·
models trained on Kaggle notebooks with time-based train/validation/test splits; thresholds chosen on
validation, test set used once.

## Judge checklist (from the build plan), checked on the live site

| A judge should be able to… | Where | Status |
|---|---|---|
| Understand the product within 30 seconds | **Set up** (the home page): one-line pitch, headline results, a self-ticking setup checklist for a bank's team, and sample-data shortcuts | ✓ |
| Choose a demo scenario: individual, small business or transaction | Set up lists the sandbox scenarios; Assess (Individual / Small business); Monitor → Sandbox (Score a transaction presets); Test on your data (upload a CSV) | ✓ |
| Submit a short profile or transaction | Assess, Business Efficiency, Monitor's scoring form | ✓ |
| See a score with the main contributing factors | Transaction drawer, Assess and Business results | ✓ |
| Watch sample transactions arrive | Transaction Monitor (simulated feed, or replay of real unseen test data) | ✓ |
| See why a transaction was flagged and what a reviewer should check | Transaction drawer: reasons, risk sources, reviewer checklist | ✓ |
| View Global Findex country context | Overview card, Assess (15 countries, mostly 2024 survey) | ✓ |
| View a business resource-efficiency profile from clear inputs | Business Efficiency | ✓ |
| See evaluation results incl. false positives and missed fraud | Model Performance: confusion matrix (3,972 caught, 34 missed, 0 false alarms), threshold slider | ✓ |
| Blocking described as a recommendation only | Drawer ("Simulated: no real transaction is blocked"), sidebar note, API docs | ✓ |

Other checks from the plan:

| Check | Result |
|---|---|
| Every metric in the UI matches the evaluation report | ✓ Model Performance is read from `backend/models/metrics.json`, the training output |
| Invalid and missing inputs are rejected | ✓ negative amount, missing fields, unknown type or country → 422; unknown transaction → 404 |
| API failure and empty states | ✓ clear message and Resume button when the API is down or waking; empty states on every list |
| Mobile and desktop layouts | ✓ all 7 pages checked at 375 px: nothing overflows sideways |
| No secrets in API responses | ✓ health shows only model versions and database type; keys stored as hashes |
| Raw datasets not in the public repo | ✓ only the 2,000-row PaySim replay sample (CC BY-SA, attributed) |
| Dataset sources, licences, dates recorded | ✓ [ml/README.md](../ml/README.md#dataset-record) |
| No claim that synthetic results equal real-bank results | ✓ stated on Model Performance and in RESULTS.md; real card-data benchmark shown alongside |
| 3-minute demo | ✓ [DEMO.md](DEMO.md#3-minute-version-the-build-plans-target) |

## Honest limitations (say these before a judge asks)

- PaySim and IBM AML are **synthetic**. On the real (anonymised) credit-card benchmark the same approach
  scores lower (precision 83%, recall 75%); both are shown.
- The laundering model generalises to a new dataset at about 200× chance but only 18% recall.
- The business module uses **self-reported** answers; World Bank Enterprise Surveys data was planned but
  not integrated. It is a readiness profile, not a verified environmental rating.
- No real bank or mobile-money integration: the Integration API is ready, but no partner is connected.
- Behaviour history lives in memory and resets when the API restarts.
- Free hosting: the API sleeps when idle; the database expires on 29 Dec 2026.

## Before pressing submit

- [ ] Fill in the team member names and roles in the submission form (not in the repo).
- [ ] Give judges the workspace admin token in a **private** field of the form (or a judges-only note), so they can open Overview, Monitor → Your transactions and Integrations. Everything else works without it.
- [ ] Make sure the workspace has traffic: connect a "Demo Wallet" and run `integrations/examples/wallet_simulator.py` against the live API.
- [ ] Confirm the deadline and what the form asks for (video? slides? repository access?).
- [ ] If a video is required: record the 3-minute demo on the live site (warm the API up first).
- [ ] Open the live app once more and run Replay and Red Team.
- [ ] Freeze `main`: no pushes after submitting, so judges see exactly what was submitted.
