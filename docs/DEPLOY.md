# Put FinTrust online (free, about 15 minutes)

The API goes on **Render**, the web app on **Vercel**. Both deploy straight from the GitHub repo,
so nothing is installed locally. Whoever owns the GitHub repo should do this, since both services
need access to it.

## 1. API on Render

1. Sign in at https://render.com with GitHub.
2. **New → Blueprint**, pick the `FinTrustAI` repo. Render reads [`render.yaml`](../render.yaml)
   and creates a free web service called `fintrust-api`. Click **Apply**.
3. Wait for the build (about 5 minutes). Then open
   `https://<your-service>.onrender.com/api/health`. You should see `"model_loaded": true` and a
   `network_model` version. Copy the base URL (without `/api/health`).

Notes:
- It installs only [`backend/requirements-deploy.txt`](../backend/requirements-deploy.txt)
  (no XGBoost or test tools) to keep the build small. With both models loaded, it peaks at
  about 340 MB, under the free plan's 512 MB.
- **The free plan sleeps after 15 minutes idle** and takes about a minute to wake up. Open the
  app a few minutes before any demo.
- Transactions and reviewer decisions are stored in SQLite on the server's temporary disk, so
  they reset when the service restarts. That is fine for a demo.

## 2. Web app on Vercel

1. Sign in at https://vercel.com with GitHub. **Add New → Project**, import `FinTrustAI`.
2. Set **Root Directory** to `frontend`. Vercel detects Next.js.
3. Under **Environment Variables** add
   `NEXT_PUBLIC_API_URL` = the Render URL from step 1 (e.g. `https://fintrust-api.onrender.com`).
4. **Deploy**. Open the URL: the sidebar should say **API Connected**.

The API already accepts requests from any `*.vercel.app` address (set by `FINTRUST_CORS_REGEX` in
`render.yaml`). If you add a custom domain, add it on Render under **Environment** as
`FINTRUST_CORS_ORIGINS=https://your-domain.com`.

## 3. Check it

- **Overview**: the chart fills up and the sidebar says API Connected.
- **Transaction Monitor → Replay real test data**: real transactions stream with ✓/✗.
- **Red Team → Run attack suite**: 7 of 7 attacks caught, 0 genuine customers flagged.

## Updating

Every push to `main` redeploys both automatically. If you change `NEXT_PUBLIC_API_URL`, redeploy
the web app (Next.js bakes it in at build time).

## Data note

`backend/data/paysim_replay.json` holds 2,000 rows of the PaySim dataset (E. A. Lopez-Rojas,
Kaggle `ealaxi/paysim1`, CC BY-SA 4.0) so the online demo can replay them. PaySim is synthetic,
so no real people's data is involved.
