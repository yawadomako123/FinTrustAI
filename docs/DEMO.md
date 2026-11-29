# Demo script (about 4 minutes)

What to show the judges, in order, and what to say. Numbers come from [RESULTS.md](RESULTS.md).

## 3-minute version (the build plan's target)

| Time | Page | Do | Say |
|---|---|---|---|
| 0:00–0:20 | Overview | Point at the live chart | "Mobile-money scams drain accounts in minutes. FinTrust checks every payment and tells a reviewer, in plain words, which look like fraud and why." |
| 0:20–1:05 | Transaction Monitor | Replay real test data → Turbo | "Real test payments the model never saw. The ✓ and ✗ are the true answers. On 50,000 unseen payments it caught 98.9% of fraud with zero false alarms." |
| 1:05–1:40 | Drawer | Click a High risk row | "Every alert says why, what to check, and recommends hold, review or allow. A person decides; nothing is blocked automatically." |
| 1:40–2:20 | Red Team | Run attack suite | "Scammers try tricks like leaving 10% behind. The model alone caught 2 of 7; with account-behaviour checks, 7 of 7, with no false alarms on genuine customers." |
| 2:20–2:45 | Integrations | Show Activity / Webhooks | "A wallet or bank plugs in with an API key and gets a signed alert back the moment something looks wrong." |
| 2:45–3:00 | Assess / Business | One click each | "The same platform shows financial-access context from World Bank Global Findex and a business resource-efficiency profile, both clearly labelled as decision support." |

The longer version below has more detail for each step and the answers to likely questions.

## Before you start (5 minutes before)

- [ ] Open https://fin-trust-ai-silk.vercel.app and check the sidebar says **API Connected**. If it is the online version, open it
      a few minutes early: the free API host sleeps when idle and takes about a minute to wake up.
- [ ] Open **Transaction Monitor**, switch to **Replay real test data**, then switch back to
      **Simulated feed**, so you know replay loads.
- [ ] Run the **Red Team** suite once so you know it works, then reload the page so it starts empty.
- [ ] Close other tabs and notifications. Browser zoom at 100%, window full screen.

## 1. The problem (20 s, Overview page)

> "Mobile money is how millions of people bank. Scammers drain accounts in minutes, and the people
> hit hardest have the least protection. FinTrust watches every transaction and tells a reviewer,
> in plain language, which ones look like fraud and why."

Point at the live chart: every bar is a transaction scored as it arrives; the dashed lines are the
review and hold cut-offs the trained model chose.

## 2. It catches real fraud it has never seen (60 s, Transaction Monitor)

1. Click **Replay real test data**, then **Turbo**.
2. While it runs:
   > "These are real test transactions from the PaySim dataset, from a time period the model never
   > trained on. The model doesn't see the answer; the Truth column shows it afterwards."
3. Point at the accuracy panel at the top (fraud caught, false alarms).
4. Click **Model mistakes**: usually empty or one row.

Headline: **on 50,000 unseen transactions it caught 98.9% of fraud with zero false alarms.**

## 3. It explains itself (40 s, transaction drawer)

Click a **High risk** row. Show:
- the probability and the recommended action (hold, review or allow),
- **Transaction details**: reference, sender, recipient, device, location,
- **Where the risk comes from**: the ML model vs the account's behaviour history,
- **Why it was scored this way**: plain-language reasons,
- the reviewer checklist and the **Clear / Hold / Escalate** buttons.

> "It never blocks money on its own. It recommends, a person decides, and every decision is logged."

## 4. It holds up when scammers try to fool it (60 s, Red Team page)

Click **Run attack suite**.

> "A model that only looks at one transaction is easy to fool: leave 10% in the account, or split
> the theft into five small transfers. We attacked our own system with 7 known scam tricks."

Point at the result: **model alone caught 2 of 7, the full engine caught 7 of 7, and none of the
5 genuine customers was flagged.** Click a row (e.g. *Split into 5 small transfers*) to show which
behaviour check fired.

## 5. Other apps can plug in (30 s, Integrations page)

Open **Integrations** (enter the admin token if asked; get it from a teammate, never show it on screen).
Pick the demo app and show the **Activity** and **Webhooks** tabs.

> "A wallet or bank connects with an API key. Every payment is checked before the money moves, and
> FinTrust pushes a signed alert back the moment something looks wrong. When the customer later
> confirms fraud, that label comes back too, so the model keeps learning."

Set up before the demo: connect an app with the built-in test receiver and run
`python integrations/examples/wallet_simulator.py --base-url https://fintrust-api-cvk8.onrender.com`
with its key, so the tabs already have traffic. (Data now persists, so this can be done the day before.)

## 6. Beyond fraud (30 s)

- **Model Performance**: honest numbers, including the real credit-card benchmark (harder than
  PaySim) and the money-laundering network model trained on IBM AML.
- **Assess a Profile**: financial-access readiness with real World Bank Global Findex data.
- **Business Efficiency**: resource-efficiency readiness for small businesses.

## Close (10 s)

> "98.9% of unseen fraud caught with zero false alarms, scam tricks caught 7 of 7, and every
> decision explained to a human. That's FinTrust."

## Likely questions

| Question | Answer |
|---|---|
| Isn't PaySim synthetic? | Yes, so we also test on the real credit-card dataset (precision 83%, recall 75%) and say so on the Model Performance page. |
| How would a bank use it? | It sits behind their payment system as an API (`POST /api/fraud/score`), returns a score and reasons in about 15 ms, and a reviewer acts on the alert. |
| What about false alarms? | 0 on 49,812 genuine unseen transactions at the high-risk cut-off; the review band catches borderline cases without blocking anyone. |
| Can it be fooled? | Known tricks are covered (Red Team). New tricks will appear, which is why it learns from reviewer decisions and keeps a human in the loop. |
| What's weakest? | The laundering model on a dataset it never saw: about 200× better than chance but only 18% recall. We say so in RESULTS.md, and retraining on both IBM datasets is the next step. |
