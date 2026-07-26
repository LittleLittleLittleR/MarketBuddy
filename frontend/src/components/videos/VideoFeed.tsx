import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, Film } from 'lucide-react';
import { videoFeedHooks } from '@/hooks/videos';
import { watchlistHooks } from '@/hooks/watchlist';
import { useRealtimePrice } from '@/context/RealtimePriceContext';
import { VideoCard } from './VideoCard';
import type { VideoFeedItem } from '@/types/video';

interface VideoFeedProps {
  enabled: boolean;
}

export function VideoFeed({ enabled }: VideoFeedProps) {
  const queryClient = useQueryClient();
  const { subscribeToTicker } = useRealtimePrice();
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeTicker, setActiveTicker] = useState<string | null>(null);
  const [addingTicker, setAddingTicker] = useState<string | null>(null);

  const { data: videos = [], isLoading, isError, refetch } = useQuery<VideoFeedItem[]>({
    queryKey: ['videoFeed'],
    queryFn: videoFeedHooks.fetchFeed,
    enabled,
    staleTime: 60_000,
  });

  // default to the first video
  const displayedActiveTicker = activeTicker ?? videos[0]?.ticker ?? null;

  // track which card is centered or in-view
  useEffect(() => {
    const container = containerRef.current;
    if (!container || videos.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const ticker = (entry.target as HTMLElement).dataset.ticker;
            if (ticker) setActiveTicker(ticker);
          }
        }
      },
      { root: container, threshold: [0, 0.6, 1] }
    );

    const cards = container.querySelectorAll('[data-ticker]');
    cards.forEach((card) => observer.observe(card));

    return () => observer.disconnect();
  }, [videos]);

  const addWatchlistMutation = useMutation({
    mutationFn: async (ticker: string) => {
      setAddingTicker(ticker);
      await watchlistHooks.addStock(ticker);
    },
    onSuccess: (_, ticker) => {
      queryClient.invalidateQueries({ queryKey: ['watchlistPrices'] });
      queryClient.invalidateQueries({ queryKey: ['videoFeed'] });
      subscribeToTicker(ticker);
    },
    onError: (error, ticker) => {
      toast.error(`Could not add ${ticker} to watchlist`, {
        description: error instanceof Error ? error.message : 'Please try again.',
      });
    },
    onSettled: () => setAddingTicker(null),
  });

  if (!enabled) return null;

  if (isLoading) {
    return (
      <div className="flex h-[70vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex h-[70vh] flex-col items-center justify-center gap-3 text-center">
        <p className="text-sm text-muted-foreground">Couldn't load video summaries.</p>
        <button
          onClick={() => refetch()}
          className="text-sm font-medium text-primary underline underline-offset-4"
        >
          Try again
        </button>
      </div>
    );
  }

  if (videos.length === 0) {
    return (
      <div className="flex h-[70vh] flex-col items-center justify-center gap-2 text-center text-muted-foreground">
        <Film className="h-8 w-8" />
        <p className="text-sm">No video summaries available yet.</p>
        <p className="text-xs">Check back once today's videos have been generated.</p>
      </div>
    );
  }

  const activeIndex = videos.findIndex((v) => v.ticker === displayedActiveTicker);

  return (
    <div
      ref={containerRef}
      className="h-[75vh] w-full max-w-md mx-auto snap-y snap-mandatory overflow-y-scroll rounded-lg border border-border/60 scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {videos.map((video, index) => {
        // only mount the actual <video> for the active card and its immediate
        // neighbors (one above, one below) so scrolling into them feels instant,
        // instead of eagerly loading every video in the feed up front
        const shouldLoad = activeIndex === -1 || Math.abs(index - activeIndex) <= 1;

        return (
          <div key={video.ticker} data-ticker={video.ticker} className="h-full w-full">
            <VideoCard
              video={video}
              isActive={displayedActiveTicker === video.ticker}
              shouldLoad={shouldLoad}
              isAdding={addingTicker === video.ticker}
              onAddToWatchlist={(ticker) => addWatchlistMutation.mutate(ticker)}
            />
          </div>
        );
      })}
    </div>
  );
}
