# FinTrust AI — machine learning

Each dataset has its **own** pipeline. They are never merged into one training set:
their columns mean different things (PaySim has account balances, the ULB card data has
anonymised PCA features, BankSim has merchant categories, IEEE has e-commerce fields) and
they were generated differently. Mixing them would produce a model that is meaningless on all of them.

## Which dataset does what

| Dataset | Role | Model served by the API? |
|---|---|---|
| [PaySim](https://www.kaggle.com/datasets/ealaxi/paysim1) | **Main fraud model.** Matches the mobile-money transactions the app scores. | **Yes** |
| [ULB Credit Card](https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud) | Benchmark on *real* (anonymised) card fraud; shows extreme class imbalance. | No, report only |
| [BankSim](https://www.kaggle.com/datasets/ealaxi/banksim1) | Benchmark on bank card payments, with customer-behaviour features. | No, report only |
| [IEEE-CIS](https://www.kaggle.com/competitions/ieee-fraud-detection/data) | Optional benchmark on real e-commerce fraud. Large (~650 MB); you must accept the competition rules on Kaggle. | No, report only |
| [Global Findex](https://www.worldbank.org/en/publication/globalfindex) | **Required.** Country financial-access context for the Assess screen. Not fraud labels. Fetched with `ml/src/fetch_findex.py` from the World Bank data API. | Served as context |
| [IMF data](https://data.imf.org/) | Country context. The **Financial Access Survey (FAS)** adds supply-side figures (mobile money accounts, agents, ATMs, branches per 100,000 adults) next to Findex. Not fraud labels. | Served as context (planned) |
| [Kaggle Finance tag](https://www.kaggle.com/datasets?tags=11108-Finance) | Source list. Pick any extra dataset only if it has fraud labels and a clear licence, and give it its own pipeline. | — |

## Get the files

Kaggle needs a free account. Download each dataset in your browser and **unzip into `ml/data/raw/`**
(this folder is git-ignored, so raw data never reaches GitHub):

```
ml/data/raw/
├── PS_20174392719_1491204439457_log.csv   # PaySim (~470 MB, 6.3M rows)
├── creditcard.csv                         # ULB (~150 MB)
├── bs140513_032310.csv                    # BankSim (~50 MB)
└── train_transaction.csv                  # IEEE-CIS (optional, ~650 MB)
```

Record the download date for each in the table at the bottom of this file.

## Train

From the `FinTrust` folder, using the backend's Python environment:

```powershell
backend\.venv\Scripts\python -m pip install xgboost
backend\.venv\Scripts\python ml\src\train_paysim.py --neg-ratio 0.1
backend\.venv\Scripts\python ml\src\benchmarks.py
```

`train_paysim.py`:

1. Checks the data: fraud rate, missing values, duplicates, fraud by transaction type.
2. Splits by time (`step`): the first 70% of hours train, the next 15% validate, the last 15% test.
3. Builds features with **`backend/app/services/features.py`**, the same code the API uses when scoring.
4. Trains a dummy baseline, class-weighted logistic regression, a balanced random forest and class-weighted XGBoost.
5. Picks the model with the best **validation PR-AUC**, then picks the alert threshold on validation (best F1 with precision ≥ 30%).
6. Evaluates **once** on the test set.
7. Writes `backend/models/model.joblib`, `model_meta.json` and `metrics.json`, plus `ml/reports/paysim_report.json`.

Restart the API. It loads the model, and the Model Performance screen switches from "placeholder" to the real numbers.

`--neg-ratio 0.1` keeps every fraud case but only 10% of the normal rows **in training**, for speed.
Validation and test sets are never resampled, so their metrics stay honest.

`benchmarks.py` runs the same model line-up on each other dataset found in `ml/data/raw/`
and writes `ml/reports/benchmarks.json`.

## What to say about the results

- PaySim is synthetic, and its balance columns make fraud unusually easy to spot. Expect very high scores, and say why.
- The ULB and IEEE benchmarks use real (anonymised) data and will score lower. That's the honest comparison.
- We report precision, recall, F1 and PR-AUC, never accuracy alone.

## Smoke test (no real data needed)

```powershell
backend\.venv\Scripts\python ml\tests\make_samples.py %TEMP%\fintrust-samples
```

Then set `FINTRUST_RAW`, `FINTRUST_REPORTS` and `FINTRUST_MODELS_OUT` to folders inside it and run
the scripts. This checks the code runs; the fake data's metrics mean nothing.

## Dataset record

Licences checked on each dataset's page on 29 Nov 2026. All training ran on Kaggle (data attached as
notebook inputs, never downloaded into this repo); the replay sample is the only data file committed.

| Dataset | Licence / terms | Used | Accessed | How we use it |
|---|---|---|---|---|
| PaySim (`ealaxi/paysim1`) | CC BY-SA 4.0 | Yes | 28 Nov 2026 | Main fraud model; 2,000 held-out rows committed as `backend/data/paysim_replay.json` (with attribution) |
| ULB Credit Card (`mlg-ulb/creditcardfraud`) | ODbL 1.0 (database), DbCL 1.0 (contents) | Yes | 28 Nov 2026 | Benchmark report only |
| BankSim (`ealaxi/banksim1`) | CC BY-NC-SA 4.0 (**non-commercial**) | Yes | 28 Nov 2026 | Benchmark report only; would need replacing for any commercial use |
| IBM AML (`ealtman2019/ibm-transactions-for-anti-money-laundering-aml`) | CDLA-Sharing 1.0 | Yes | 28 Nov 2026 | Network (laundering) model trained on HI-Small, tested on LI-Small |
| Global Findex (World Bank API) | World Bank open data, CC BY 4.0 | Yes | 28 Nov 2026 | Country context on Overview and Assess; `backend/data/findex.json` |
| IEEE-CIS | Kaggle competition rules | No | — | Not used |
| IMF FAS | IMF terms | No | — | Planned only |

Preprocessing for each is in its training script in `ml/src/` (`train_paysim.py`, `benchmarks.py`,
`train_aml.py`, `fetch_findex.py`), and the data checks each script ran are saved in `ml/reports/`.
