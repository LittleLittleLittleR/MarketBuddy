# Developer guide

- [Architecture](#architecture)
- [Set up your machine](#set-up-your-machine)
- [Where to find things](#where-to-find-things)
- [How the main features work](#how-the-main-features-work)
- [API](#api)
- [Data](#data)
- [Test a change](#test-a-change)
- [Known limits](#known-limits)

## Architecture

The browser talks to two systems:

- **Supabase** handles sign-in and stores watchlists, portfolios, trades and alerts. The frontend reads and writes these directly.
- **The FastAPI server** does what needs a secret key or a schedule: prices, charts, summaries, videos and emails. It checks the user's Supabase login token on each request.

Redis holds data that changes often or costs money to fetch again. The server must run as **one process**, because WebSocket connections are kept in its memory and the scheduled jobs run inside it.

## Set up your machine

You need Python 3.12 and Node.js 22, plus FFmpeg if you work on videos. To run only the tests, follow the [quick start](../README.md#quick-start) instead, which needs no settings.

### Backend

1. Create a file named `.env` in `backend/` with the settings below. Git ignores it. Never commit it.
2. In `backend/`, create and activate a virtual environment, then install the packages:

   ```bash
   python -m venv venv
   source venv/bin/activate        # Windows: venv\Scripts\activate
   pip install -r requirements.txt -r requirements-dev.txt
   ```

3. Start the server:

   ```bash
   uvicorn app.main:app --reload
   ```

The server runs at http://localhost:8000, with interactive API pages at http://localhost:8000/docs.

| Setting | What it is for |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | Database and sign-in. The secret key has full access, so keep it on the server. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Redis cache |
| `BRIGHTDATA_API_TOKEN` | News search |
| `OPENAI_API_KEY` | Summaries, video scripts and voices |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `S3_BUCKET` | Video storage |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Emails |
| `ADMIN_SECRET` | A long random value of your own, needed to call the admin and test routes |
| `BRIGHTDATA_SERP_ZONE` | Optional. Default: `serp_api1` |
| `ALLOWED_ORIGINS` | Optional. Sites that may call the API, as a JSON list such as `["http://localhost:3000"]`. Default: localhost ports 3000 and 5173 |
| `DEBUG` | Optional. `true` prints the news text sent to the AI |

Every setting without "Optional" must be present, or the server won't start. A placeholder is enough for a service you aren't using, and calls to that service then fail. With real keys, the scheduled jobs start too, and they can send emails and use paid services.

### Frontend

1. Create a file named `.env` in `frontend/`:

   ```
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   VITE_API_BASE_URL=http://localhost:8000
   ```

   Values that start with `VITE_` are visible to anyone who opens the site, so never put a secret key here.
2. In `frontend/`, install and start it:

   ```bash
   npm ci
   npm run dev
   ```

3. Open http://localhost:3000.

Live prices don't use `VITE_API_BASE_URL`. To get them from your own server, change `WS_URL` in `src/context/RealtimePriceContext.tsx` to the `localhost` line next to it, and don't commit that change.

## Where to find things

### Backend: `backend/app/`

| Folder or file | Contents |
| --- | --- |
| `main.py` | App start-up and the scheduled jobs |
| `config.py` | Settings read from `.env` |
| `routers/` | API routes, grouped by topic |
| `services/` | The work behind the routes: prices, charts, AI, videos, emails |
| `repositories/` | Database reads and writes for summaries, earnings and email jobs |
| `dependencies/` | Shared clients and sign-in checks, used with FastAPI's `Depends` |
| `schemas/` | Request and response shapes |
| `templates/` | HTML emails |
| `utils/` | Market hours, ticker checks, rate limits, log filtering |

### Frontend: `frontend/src/`

| Folder | Contents |
| --- | --- |
| `pages/` | One folder per page: landing, sign-in, dashboard (`Home`), stock |
| `components/` | Parts of pages. `components/ui/` holds the shadcn/ui building blocks |
| `hooks/` | Loads data and prepares it for display |
| `db/` | Supabase reads and writes |
| `api/` | Calls to the FastAPI server |
| `context/` | The signed-in user and live prices, shared by all pages |
| `lib/` | Helpers, including the profit calculations in `portfolioMath.ts` |
| `types/` | TypeScript types, including the database tables |

A component calls `hooks/`, which calls `db/` or `api/`. Keep to this order so that components don't depend on how data is stored.

## How the main features work

### Live prices

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Server
    participant R as Redis
    participant Y as Yahoo Finance
    B->>S: Connect to /ws/prices with login token
    S->>R: Read saved prices
    S-->>B: PRICE_UPDATE for the user's stocks
    loop Every minute while the market is open
        S->>Y: Fetch prices of stocks being watched
        S->>R: Save prices
        S-->>B: PRICE_UPDATE for each user's stocks
    end
    B->>S: SUBSCRIBE_TICKER when a stock is added
```

One request to Yahoo Finance serves everyone who watches a stock, so more users don't mean more requests. The minute is skipped when nobody is connected and no alert is active.

### Summaries and videos

```mermaid
flowchart LR
    News["News from the past 24 hours"] --> Sum["GPT-4o summary"]
    Sum --> Store["Redis and Supabase"]
    News --> Script["Short script"] --> Voice["AI voice"]
    Prices["Price charts"] --> Video["FFmpeg video"]
    Voice --> Video --> S3["S3"]
```

Summaries are made daily and when a user opens the Feed tab and none is saved. Videos are made only on request: `GET /api/videos/{ticker}/latest` answers `PENDING` while one is being made, and the page asks again until it is `READY`.

### Scheduled jobs

They all start in `lifespan` in `main.py`.

| Job | When | What it does |
| --- | --- | --- |
| `on_the_dot_clock_scheduler` | Each minute, market open | Fetches and sends prices |
| `price_alert_scheduler` | Each minute, market open | Turns off alerts that were reached and emails their owners |
| `market_close_scheduler` | 3 minutes after the market closes | Saves closing prices |
| `daily_analysis_scheduler` | 6 AM Singapore | Writes summaries for all tracked stocks |
| `earnings_scheduler` | 8 AM Singapore | Updates earnings that are missing or due today |
| `monthly_digest_scheduler` | 1st of the month, 9 AM Singapore | Adds one email job per user |
| `email_job_queue_worker` | Every 30 seconds | Sends waiting monthly emails, with up to 3 attempts each |

### Average price and profit

`calculateHolding` in `portfolioMath.ts` reads trades from oldest to newest. A buy adds to the total cost. A sell removes shares at the average price so far, so it leaves the average unchanged. The monthly email has its own version in `portfolio_digest_service.py`, so change both together.

## API

Routes need an `Authorization: Bearer <login token>` header unless the table says otherwise. Request and response details are at `/docs` on a running server.

| Route | Purpose |
| --- | --- |
| `POST /api/tickers` | Prices for up to 50 tickers |
| `GET /api/tickers/{ticker}/candles?range=1D` | Chart data. Range: `1D`, `1W`, `1M` or `1Y` |
| `GET /api/tickers/{ticker}/profile` | Company name and key figures |
| `POST /api/analyse-stocks` | Summaries for up to 50 tickers |
| `GET /api/earnings` and `GET /api/earnings/{ticker}` | Saved earnings |
| `POST /api/earnings/{ticker}/refresh` | Fetches earnings again |
| `GET /api/videos` | Today's finished videos |
| `GET /api/videos/{ticker}/latest` | One video, made if needed |
| `WS /ws/prices?token=...` | Live prices. Uses the `token` value instead of the header |
| `GET /api/email/unsubscribe?token=...` | Stops the monthly email. Uses the token from the email |
| `POST /api/admin/...` and `/api/test/...` | Manual runs for developers. Need the `X-Admin-Secret` header instead of a login |

## Data

```mermaid
erDiagram
    profiles ||--o{ portfolios : owns
    profiles ||--o{ watchlist_stocks : follows
    profiles ||--o{ price_alerts : sets
    portfolios ||--o{ trades : contains
    stocks ||--o{ trades : "traded in"
    stocks ||--o{ watchlist_stocks : "listed in"
    stocks ||--o{ price_alerts : "watched by"
    stocks ||--o{ summaries : "described by"
```

The server also uses `earnings`, `daily_candles`, `email_preferences` and `email_job_queue`.

A stock must have a row in `stocks` before a trade or watchlist entry can refer to it. `resolveStock` in `hooks/stock.ts` checks the ticker and adds that row.

The main Redis keys:

| Key | Contents | Kept for |
| --- | --- | --- |
| `portfolio:tickers` | All tracked tickers | Until removed |
| `stock:prices` | Latest price of each ticker | Until replaced |
| `stock:{ticker}:summary:daily` | Latest summary | 24 hours |
| `stock:{ticker}:video:daily` | Where today's video is stored | Until 6 AM Singapore |
| `stock:{ticker}:candles:{range}` | Chart data except `1Y`, which is in Supabase | 1 to 15 minutes |

## Test a change

In `backend/`, with the virtual environment active:

```bash
python -m pytest -q
ruff check app tests
```

In `frontend/`:

```bash
npm run lint
npm test
npm run build
```

GitHub Actions runs the same checks on each push, and also runs the backend tests in Docker:

```bash
docker build --target test -t marketbuddy-backend-test .
docker run --rm marketbuddy-backend-test
```

Put new backend tests in `backend/tests/`, where `conftest.py` supplies fake settings so that tests need no keys. Frontend tests sit next to the file they test, such as `portfolioMath.test.ts`.

## Known limits

- **The migrations can't build a new database.** The third one stops with an error because it adds a required `company_name` column after the second has added stocks without one. Several newer tables, such as `price_alerts` and `earnings`, have no migration. Use a Supabase project that already has the tables.
- **Sharing summaries by email** calls a Supabase function named `resend-email`, which isn't in this repository.
- **Two addresses are written in the code**: the live price server in `RealtimePriceContext.tsx` and the unsubscribe link in `monthly_digest.html`. Change both if you host your own copy.
- **The Feed uses every stock in `stocks`**, not only the user's watchlist, and the API accepts at most 50 at a time.
- **Daily videos are switched off** in `daily_analysis_scheduler`, so videos are made only on request.
- **The monthly email's trade list** covers the month that has just begun, not the one that ended.
