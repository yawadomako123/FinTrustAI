# FinTrust AI: results on unseen transactions

Run on 28 Nov 2026 with `ml/notebooks/evaluate_unseen_on_kaggle.ipynb` (reproduce it: see [TESTING.md](TESTING.md)).
"Unseen" means the models never saw these transactions in training, threshold choice or rule tuning.

## 1. Fresh PaySim transactions: did the new system get smarter?

50,000 transactions drawn from the held-out final period (hours 379–743), at the real fraud rate,
**excluding** the 2,000 replay transactions (one rule was tuned on those). 188 were fraud (0.38%).

| | Fraud caught | Precision | False alarms on 49,812 genuine | Accuracy |
|---|---|---|---|---|
| **Old: ML model alone** (high risk) | 186 / 188 (98.9%) | 100% | 0 | 99.996% |
| **New: full engine** (high risk) | 186 / 188 (98.9%) | 100% | 0 | 99.996% |
| New: full engine (high risk **or** review) | 186 / 188 (98.9%) | 99.5% | 1 (0.002%) | 99.994% |

- Both missed transactions were CASH_OUTs.
- **On plain PaySim the new layers neither help nor hurt.** PaySim gives every transaction a brand-new
  sender with no history, so the behaviour and network checks have almost nothing to read. The
  important part: adding them caused **no new false alarms** on 49,812 genuine customers.

## 2. Where the new system IS smarter: scammers who try to fool it

| Test | Old: model alone | New: full engine |
|---|---|---|
| Red Team: 7 evasion tricks (leave 10%, split theft, mule ring, SIM swap, …) | 2 of 7 flagged | **7 of 7 flagged** |
| Red Team: 5 genuine-customer patterns | 0 false alarms | 0 false alarms |
| Replay: 2,000 real test transactions, 150 fraud | 148 caught | 149 caught, 0 false alarms |

The model alone is fooled by changing one transaction's shape (e.g. leaving 10% in the account);
the engine looks at the account's history, so the same trick no longer works.
(The red-team attacks were written by us, so this shows known tricks are covered, not every scam.)

## 3. Network (laundering) model on a dataset it never saw

Trained on IBM AML **HI-Small**; tested on IBM AML **LI-Small**, generated separately with half the
laundering rate: 6,924,049 transactions, 3,565 laundering (0.05%).

| | Recall | Precision | False-alarm rate | PR-AUC |
|---|---|---|---|---|
| Own test set (HI-Small, final days) | 49% | 69% | 0.05% | 0.53 |
| **Different dataset (LI-Small)** | **18%** (631 / 3,565) | **9%** | 0.09% | **0.10** (random: 0.0005, ≈200×) |

**Honest reading:** it still finds laundering far better than chance on data it never saw, but much
less well than on its own data, and only about 1 in 11 of its alerts there is real. Two reasons:
laundering is rarer in LI-Small (so the same threshold produces relatively more false alarms), and
patterns differ between the two simulations. This is why the engine only uses the network model as
one signal among several, and only when there is account history.

**Next step to improve it:** train on HI-Small **and** LI-Small together (same columns, same
generator, so combining them is valid) and re-choose the threshold on a mix of both.

## One-line summary for judges

> On 50,000 unseen transactions the system caught 98.9% of fraud with zero false alarms. Against
> scammers deliberately trying to fool it, our new behaviour layer took detection from 2 of 7 tricks
> to 7 of 7. Our laundering model generalises to a new dataset at 200× better than random, and we
> know exactly where it is weaker.
