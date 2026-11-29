# Where we are and what's next

Last updated 29 Nov 2026. Pick a task, put your name on it in the team board, and work on a branch
(see "Working together" in the README) so nobody edits the same files at once.

## Where we are

| Piece | Status | Where |
|---|---|---|
| Website | Live | https://fin-trust-ai-silk.vercel.app (Vercel project `fin-trust-ai`) |
| API + trained models | Live | https://fintrust-api-cvk8.onrender.com/docs (Render service `fintrust-api`) |
| Database | Live, data persists, closed to the internet | Render PostgreSQL `fintrust-db` |
| Fraud model (PaySim) | 98.9% of unseen fraud caught, 0 false alarms on 49,812 genuine | [RESULTS.md](RESULTS.md) |
| Behaviour layer + Red Team | 7 of 7 scam tricks caught (model alone: 2 of 7) | Red Team page |
| Laundering (network) model | About 200× better than chance on a new dataset, but only 18% recall | [RESULTS.md](RESULTS.md) |
| Integration API for other apps | Keys, `/v1/score`, signed webhooks, outcomes, Python/JS clients | [INTEGRATION.md](INTEGRATION.md) |
| Demo script | Written, 6 steps, about 4.5 minutes | [DEMO.md](DEMO.md) |

Every push to `main` redeploys the website and the API automatically (about 1 and 5 minutes).

## Dates and limits to remember

- **29 Dec 2026: the free database is deleted** unless it is upgraded (Render → `fintrust-db` →
  Upgrade, from about $6/month) or the data is exported. No backups on the free plan.
- **The free API sleeps after 15 minutes idle** and takes about a minute to wake. Open the site
  5 minutes before any demo or judging slot.
- The website's simulated feed writes every transaction it scores to the database while a tab is open
  (about 2,000 an hour). 1 GB is plenty for weeks, but close idle tabs.
- The **admin token** (Render → `fintrust-api` → Environment → `FINTRUST_ADMIN_TOKEN`) unlocks the
  Integrations page. Share it only in the private team chat; never on screen or in the repo.

## Must do before judging

| # | Task | Who (suggested) | Done when |
|---|---|---|---|
| 1 | **Rehearse the demo on the live site** twice, with a timer | Presenter | Under 5 minutes, nobody reads from notes |
| 2 | **Set up the demo app**: Integrations → connect "Demo Wallet" (test receiver), run the wallet simulator against the live API | Backend | Activity and Webhooks tabs show traffic |
| 3 | **Design pass on the pages not yet restyled**: Assess a Profile, Business Efficiency, Model Performance, Red Team, Integrations, to match the new Overview/Monitor look | Design | All pages look like one product, including on a phone |
| 4 | **Check every page on a phone** (Chrome dev tools, 375 px wide) | Design | Nothing overlaps or scrolls sideways except tables |
| 5 | **Pitch slides** (problem, live demo, results, how a bank plugs in, honest limits, team) | Presenter | Numbers match RESULTS.md exactly |
| 6 | **Freeze `main` the day before judging**: only fixes, each checked on the live site after deploy | Everyone | No surprise redeploys during judging |

## Should do if there is time

| # | Task | Why |
|---|---|---|
| 7 | **Protect the dashboard**: turn on Vercel password protection, or put reviewer actions behind the admin token | Anyone with the link can press Clear/Hold today |
| 8 | **Save behaviour history in the database** (now in memory) | After a restart the behaviour checks forget accounts' recent activity |
| 9 | **Show live accuracy from reported outcomes** on Model Performance (precision from apps' fraud/genuine reports) | Shows the feedback loop working, not just offline test numbers |
| 10 | **Retrain the laundering model on IBM HI-Small + LI-Small together** (Kaggle notebook, no installs, about 30 min) | Its weakest number (18% recall on a new dataset) |
| 11 | **Tag where each transaction came from** (simulated feed, replay, connected app) and let the Overview filter by it | Keeps demo traffic apart from "real" app traffic |

## After the hackathon (if we continue)

- Upgrade or move the database before 29 Dec 2026; turn on backups.
- Proper sign-in for reviewers (roles: reviewer, admin) and an audit view of every decision.
- Retrain regularly on confirmed outcomes from connected apps, and watch for drift.
- Pilot with one real mobile-money partner on anonymised data, in shadow mode (score, don't act).
- Shared store (Redis) for behaviour history and rate limits so the API can run on several servers.

## Who to ask about what

| Area | Files |
|---|---|
| Screens and design | `frontend/app/**`, `frontend/components/**`, `frontend/app/globals.css` |
| API, database, integrations | `backend/app/**`, `render.yaml`, `integrations/**` |
| Models and evaluation | `ml/**`, `backend/models/**`, `docs/RESULTS.md` |
| Demo and pitch | `docs/DEMO.md`, slides |
