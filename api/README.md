# api

Stores stations and joins the modules into one service. **Owner: Arnav.**

It does no calculations. Anything worth testing belongs in a module.

```bash
pip install -e contracts -e engine -e "vision[video]" -e advisor -e "api[dev]"
pytest api
uvicorn shifttwin_api.main:app --port 8000 --reload
```

## Tasks

The routes and the database already work. What is left:

| # | Task | Done when |
|---|---|---|
| 1 | Put the API online with PostgreSQL | `/health` answers from a public address |
| 2 | Put `web/` online, with `NEXT_PUBLIC_API_URL` set to that address | The site opens on a phone and saves a station |
| 3 | Allow the site's address in `WEB_ORIGINS` | The browser shows no CORS errors |

Please don't change how the website looks. Its design is final.

## Put it online for about nothing

| Part | Where | Cost |
|---|---|---|
| Database | [Neon](https://neon.com/pricing) | Free, no card |
| API, engine and CCTV | [Google Cloud Run](https://cloud.google.com/run/pricing) | Free up to about 25 busy hours a month at this size. Needs a billing card. |
| Website | [Vercel](https://vercel.com/docs/plans/hobby) | Free for non-commercial use |

Do them in this order, because each one needs an address from the one before.

**1. Neon.** Create a project in Singapore and copy its connection string. That is
the `DATABASE_URL`. It contains a password, so never commit it.

**2. Cloud Run.** Open [Cloud Shell](https://shell.cloud.google.com), which needs no
install, clone the repo and run this from the top of it:

```bash
gcloud run deploy shifttwin-api --source . --region asia-south1 \
  --allow-unauthenticated --cpu 2 --memory 2Gi \
  --min-instances 0 --max-instances 1 --concurrency 8 --timeout 300
```

Mumbai (`asia-south1`) is close by and in Google's cheaper price tier. Singapore and
Delhi are not.

In the console, open the service and add `DATABASE_URL` under Variables. Check that
`/health` answers. Then set a budget alert, so a surprise can't get expensive.

**3. Vercel.** Import the repo, set the root directory to `web`, and set
`NEXT_PUBLIC_API_URL` to the Cloud Run address without a slash at the end.

**4. Back in Cloud Run,** set `WEB_ORIGINS` to the Vercel address.

After a quiet spell, the first request is slow while the container wakes up. On demo
day, set the minimum instances to 1, then back to 0 afterwards.

## Reset the demo

```bash
python -m shifttwin_api.reset   # deletes every station, then adds the three samples back
```

It uses `DATABASE_URL`, so set it to the Neon string to reset the online demo.

## Settings

Data goes to a local SQLite file. Set `DATABASE_URL` to use PostgreSQL, and
install the driver with `pip install -e "api[postgres]"`.

There are no user accounts yet. Anyone who can reach the API can edit stations,
so put only demo data on a public server.
