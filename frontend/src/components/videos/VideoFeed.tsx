import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, Film, ChevronUp } from 'lucide-react';
import { videoFeedHooks } from '@/hooks/videos';
import { watchlistHooks } from '@/hooks/watchlist';
import { useVideoPrefs } from '@/hooks/useVideoPrefs';
import { VideoCard } from './VideoCard';
import type { VideoFeedItem } from '@/types/video';

interface VideoFeedProps {
  enabled: boolean;
}

export function VideoFeed({ enabled }: VideoFeedProps) {
  const queryClient = useQueryClient();
  const { muted, setMuted, scrollHintSeen, markScrollHintSeen } = useVideoPrefs();
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeTicker, setActiveTicker] = useState<string | null>(null);
  const [removingTicker, setRemovingTicker] = useState<string | null>(null);
  const [hintDismissed, setHintDismissed] = useState(false);

  const { data: videos = [], isLoading, isError, refetch } = useQuery<VideoFeedItem[]>({
    queryKey: ['videoFeed'],
    queryFn: videoFeedHooks.fetchFeed,
    enabled,
    staleTime: 60_000,
  });

  const displayedActiveTicker = activeTicker ?? videos[0]?.ticker ?? null;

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

  const showHint = !scrollHintSeen && !hintDismissed && videos.length > 1;

  useEffect(() => {
    if (!showHint) return;
    const timer = setTimeout(() => {
      setHintDismissed(true);
      markScrollHintSeen();
    }, 3000);
    return () => clearTimeout(timer);
  }, [showHint, markScrollHintSeen]);

  const unfollowMutation = useMutation({
    mutationFn: async (ticker: string) => {
      setRemovingTicker(ticker);
      await watchlistHooks.deleteStock(ticker);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['watchlistPrices'] });
      queryClient.invalidateQueries({ queryKey: ['videoFeed'] });
    },
    onError: (error, ticker) => {
      toast.error(`Could not remove ${ticker}`, {
        description: error instanceof Error ? error.message : 'Please try again.',
      });
    },
    onSettled: () => setRemovingTicker(null),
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
        <p className="text-sm">You're not watching any stocks yet.</p>
        <p className="text-xs">Add some to your watchlist to get video summaries.</p>
      </div>
    );
  }

  return (
    <div className="relative mx-auto w-full max-w-md">
      <div
        ref={containerRef}
        className="h-[85vh] w-full snap-y snap-mandatory overflow-y-scroll rounded-lg border border-border/60 scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:h-[75vh]"
      >
        {videos.map((video) => (
          <div key={video.ticker} data-ticker={video.ticker} className="h-full w-full">
            <VideoCard
              video={video}
              isActive={displayedActiveTicker === video.ticker}
              isRemoving={removingTicker === video.ticker}
              muted={muted}
              onSetMuted={setMuted}
              onUnfollow={(ticker) => unfollowMutation.mutate(ticker)}
            />
          </div>
        ))}
      </div>

      {showHint && (
        <div className="pointer-events-none absolute inset-x-0 bottom-24 flex flex-col items-center gap-1 text-white">
          <ChevronUp className="h-7 w-7 animate-bounce drop-shadow-lg" />
          <span className="rounded-full bg-black/60 px-3 py-1 text-xs font-medium backdrop-blur-sm">
            Swipe up for more
          </span>
        </div>
      )}
    </div>
  );
}
