import { stockService } from '@/db/stock';
import { watchlistStockService } from '@/db/watchlist_stock';
import type { VideoFeedItem } from '@/types/video';

const fetchFeed = async (): Promise<VideoFeedItem[]> => {
  const [stocks, watchlistStocks] = await Promise.all([
    stockService.getStocks(),
    watchlistStockService.getMyWatchlistStocks(),
  ]);

  const stockByTicker = new Map(stocks.map((s) => [s.ticker.toUpperCase(), s]));
  const tickers = [
    ...new Set(watchlistStocks.map((s) => s.stock_ticker.toUpperCase())),
  ];

  return tickers
    .map((ticker): VideoFeedItem => {
      const stock = stockByTicker.get(ticker);

      const current_price = stock?.current_price ?? null;
      const open_price = stock?.open_price ?? null;

      return {
        ticker,
        company_name: stock?.company_name ?? ticker,
        current_price,
        change_percent:
          current_price !== null && open_price !== null && open_price !== 0
            ? ((current_price - open_price) / open_price) * 100
            : null,
      };
    })
    .sort((a, b) => {
      const aUpdated = stockByTicker.get(a.ticker)?.updated_at ?? '';
      const bUpdated = stockByTicker.get(b.ticker)?.updated_at ?? '';
      return bUpdated.localeCompare(aUpdated);
    });
};

export const videoFeedHooks = {
  fetchFeed,
};
