import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LineChart, Loader2, Film, Volume2, VolumeX } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { VideoFeedItem } from '@/types/video';

interface VideoCardProps {
  video: VideoFeedItem;
  isActive: boolean;
  shouldLoad: boolean;
  isAdding: boolean;
  onAddToWatchlist: (ticker: string) => void;
}

// mounted only when card is within the load window
// state resets whenever it mounts/unmounts
function VideoPlayer({ url, isActive }: { url: string; isActive: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isMuted, setIsMuted] = useState(true);
  const [isLoaded, setIsLoaded] = useState(false);

  // play/pause based on whether card is the one currently in view
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    if (isActive) {
      el.play().catch(() => {
        // autoplay can be blocked before user interaction
      });
    } else {
      el.pause();
      el.currentTime = 0;
    }
  }, [isActive]);

  return (
    <>
      <video
        ref={videoRef}
        src={url}
        muted={isMuted}
        loop
        playsInline
        preload="metadata"
        onLoadedData={() => setIsLoaded(true)}
        className="h-full w-full object-contain bg-black"
      />

      {!isLoaded && (
        <div className="absolute inset-0 flex items-center justify-center bg-black">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      )}

      <button
        type="button"
        onClick={() => setIsMuted((m) => !m)}
        aria-label={isMuted ? 'Unmute' : 'Mute'}
        className="absolute top-4 right-4 rounded-full bg-black/50 p-2 text-white backdrop-blur-sm hover:bg-black/70"
      >
        {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
      </button>
    </>
  );
}

export function VideoCard({ video, isActive, shouldLoad, isAdding, onAddToWatchlist }: VideoCardProps) {
  const navigate = useNavigate();

  const isPositive = (video.change_percent ?? 0) >= 0;

  return (
    <div className="relative h-full w-full snap-start snap-always flex items-center justify-center bg-black">
      {shouldLoad ? (
        <VideoPlayer url={video.url} isActive={isActive} />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-black text-white/40">
          <Film className="h-8 w-8" />
          <span className="text-xs font-medium">{video.ticker}</span>
        </div>
      )}

      {/* bottom info + actions overlay */}
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-5 pt-16">
        <div className="min-w-0 text-white">
          <p className="text-lg font-bold tracking-tight">{video.ticker}</p>
          <p className="truncate text-sm text-white/80">{video.company_name}</p>
          {video.current_price !== null && (
            <p
              className={cn(
                'mt-1 text-sm font-medium',
                isPositive ? 'text-green-400' : 'text-red-400'
              )}
            >
              ${video.current_price.toFixed(2)}
              {video.change_percent !== null && (
                <span className="ml-1">
                  ({isPositive ? '+' : ''}
                  {video.change_percent.toFixed(2)}%)
                </span>
              )}
            </p>
          )}
        </div>

        <div className="flex flex-col items-center gap-3 shrink-0">
          <div className="flex flex-col items-center gap-1">
            <Button
              size="icon-lg"
              variant={video.is_watched ? 'secondary' : 'default'}
              disabled={video.is_watched || isAdding}
              onClick={() => {
                if (video.is_watched) return;
                onAddToWatchlist(video.ticker);
                toast.success(`Added ${video.ticker} to watchlist`);
              }}
              className="rounded-full"
              aria-label="Add to watchlist"
            >
              {isAdding ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <span className="text-xl leading-none">{video.is_watched ? '★' : '☆'}</span>
              )}
            </Button>
            <span className="text-[10px] text-white/80">
              {video.is_watched ? 'Watching' : 'Watch'}
            </span>
          </div>

          <div className="flex flex-col items-center gap-1">
            <Button
              size="icon-lg"
              variant="outline"
              onClick={() => navigate(`/stock/${video.ticker}`)}
              className="rounded-full bg-black/40 border-white/30 text-white hover:bg-black/60 hover:text-white"
              aria-label="View stock dashboard"
            >
              <LineChart className="h-5 w-5" />
            </Button>
            <span className="text-[10px] text-white/80">Dashboard</span>
          </div>
        </div>
      </div>
    </div>
  );
}
