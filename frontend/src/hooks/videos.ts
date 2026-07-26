import { fetchVideoFeed } from '@/api/videos';
import { stockService } from '@/db/stock';
import { watchlistStockService } from '@/db/watchlist_stock';
import type { VideoFeedItem } from '@/types/video';

const fetchFeed = async (): Promise<VideoFeedItem[]> => {
  const [videos, stocks, watchlistStocks] = await Promise.all([
    fetchVideoFeed(),
    stockService.getStocks(),
    watchlistStockService.getMyWatchlistStocks(),
  ]);

  const stockByTicker = new Map(stocks.map((s) => [s.ticker.toUpperCase(), s]));
  const watchedTickers = new Set(
    watchlistStocks.map((s) => s.stock_ticker.toUpperCase())
  );

  return videos
    .map((video): VideoFeedItem => {
      const ticker = video.ticker.toUpperCase();
      const stock = stockByTicker.get(ticker);

      const current_price = stock?.current_price ?? null;
      const open_price = stock?.open_price ?? null;

      return {
        ticker,
        company_name: stock?.company_name ?? ticker,
        url: video.url,
        current_price,
        change_percent:
          current_price !== null && open_price !== null && open_price !== 0
            ? ((current_price - open_price) / open_price) * 100
            : null,
        is_watched: watchedTickers.has(ticker),
      };
    })
    // most recently updated stocks first
    .sort((a, b) => {
      const aUpdated = stockByTicker.get(a.ticker)?.updated_at ?? '';
      const bUpdated = stockByTicker.get(b.ticker)?.updated_at ?? '';
      return bUpdated.localeCompare(aUpdated);
    });
};

export const videoFeedHooks = {
  fetchFeed,
};
