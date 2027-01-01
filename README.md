# MarketBuddy

MarketBuddy is a web app that keeps your US stocks, your trades and the news about them in one place. It shows near-live prices, works out your average cost and profit, and uses AI to turn the last day of news about a stock into a short summary or a 20-second video.

![Watchlist with prices and today's change](docs/images/watchlist.png)

*Screenshots use made-up numbers.*

## Who it is for

People who follow a handful of US stocks and don't want to check prices, news sites and a spreadsheet separately.

| As someone who... | I want to... | So that... |
| --- | --- | --- |
| follows several stocks | see all their prices on one page | I don't look up each ticker |
| has little time for news | read one summary per stock | I know why a price moved |
| buys in several batches | see my average price and profit | I don't keep a spreadsheet |
| waits for a certain price | get an alert when it is reached | I don't have to keep watching |

MarketBuddy records trades you type in. It does not connect to a broker or place orders, and its AI summaries can be wrong, so they are not financial advice.

## Features

- **Watchlist**: prices refresh about once a minute while the US market is open.
- **Portfolios**: record buys and sells, and see quantity, average price and profit per share.
- **Stock pages**: price chart, key figures, earnings, AI summary and video.
- **Feed**: AI news summaries that you can export as a PDF.
- **Videos**: short narrated recaps of the stocks on your watchlist, made when you ask for them.
- **Alerts and emails**: price alerts, and a portfolio summary on the 1st of each month.

The [user guide](docs/user-guide.md) explains how to use each one.

## How it works

```mermaid
flowchart LR
    Browser["React app"] -->|"accounts, watchlist, trades"| DB[("Supabase")]
    Browser -->|"prices, charts, summaries, videos"| API["FastAPI server"]
    API -->|"live prices over WebSocket"| Browser
    API --> DB
    API --> Redis[("Redis cache")]
    API --> Yahoo["Yahoo Finance"]
    API --> News["Bright Data news search"]
    API --> OpenAI["OpenAI"]
    API --> S3["S3 video storage"]
    API --> Resend["Resend email"]
```

| Part | Built with |
| --- | --- |
| `frontend/` | React, TypeScript, Vite, Tailwind CSS, TanStack Query |
| `backend/` | Python 3.12, FastAPI, yfinance, FFmpeg |
| `frontend/supabase/` | Database migrations and Supabase settings |

## Quick start

You need Python 3.12 and Node.js 22. The tests need no accounts or keys:

```bash
git clone https://github.com/LittleLittleLittleR/MarketBuddy.git
cd MarketBuddy/backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt -r requirements-dev.txt
python -m pytest -q

cd ../frontend
npm ci
npm test
```

Running the full app needs accounts with the services in the diagram. The [developer guide](docs/developer-guide.md) lists the settings and the steps.

## Authors

MarketBuddy is made by Rayyan and Raphael.
