import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { LineChart, Loader2, Film, Volume2, VolumeX, Maximize, Star } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { fetchLatestVideo } from '@/api/videos';
import type { VideoFeedItem } from '@/types/video';

interface VideoCardProps {
  video: VideoFeedItem;
  isActive: boolean;
  isRemoving: boolean;
  muted: boolean;
  onSetMuted: (value: boolean) => void;
  onUnfollow: (ticker: string) => void;
}

interface VideoPlayerProps {
  url: string;
  isActive: boolean;
  muted: boolean;
  onSetMuted: (value: boolean) => void;
}

function VideoPlayer({ url, isActive, muted, onSetMuted }: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [forcedMute, setForcedMute] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);

  const effectiveMuted = muted || forcedMute;

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    if (isActive) {
      el.play().catch(() => {
        if (!muted) {
          el.muted = true;
          setForcedMute(true);
          el.play().catch(() => {});
        }
      });
    } else {
      el.pause();
      el.currentTime = 0;
    }
  }, [isActive, muted]);

  const toggleMute = () => {
    if (effectiveMuted) {
      setForcedMute(false);
      onSetMuted(false);
    } else {
      onSetMuted(true);
    }
  };

  const enterFullscreen = () => {
    const el = videoRef.current as
      | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
      | null;
    if (!el) return;
    if (el.requestFullscreen) {
      el.requestFullscreen().catch(() => {});
    } else if (el.webkitEnterFullscreen) {
      el.webkitEnterFullscreen();
    }
  };

  return (
    <>
      <video
        ref={videoRef}
        src={url}
        muted={effectiveMuted}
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

      <div className="absolute top-4 right-4 z-10 flex flex-col gap-2">
        <button
          type="button"
          onClick={toggleMute}
          aria-label={effectiveMuted ? 'Unmute' : 'Mute'}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm hover:bg-black/70"
        >
          {effectiveMuted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
        </button>
        <button
          type="button"
          onClick={enterFullscreen}
          aria-label="Fullscreen"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm hover:bg-black/70"
        >
          <Maximize className="h-5 w-5" />
        </button>
      </div>
    </>
  );
}

export function VideoCard({
  video,
  isActive,
  isRemoving,
  muted,
  onSetMuted,
  onUnfollow,
}: VideoCardProps) {
  const navigate = useNavigate();

  const { data: status } = useQuery({
    queryKey: ['video', video.ticker],
    queryFn: () => fetchLatestVideo(video.ticker),
    enabled: isActive,
    refetchInterval: (query) =>
      query.state.data?.status === 'PENDING' ? 10_000 : false,
    staleTime: 5 * 60_000,
  });

  const url = status?.url ?? null;
  const isPositive = (video.change_percent ?? 0) >= 0;

  const renderMedia = () => {
    if (!isActive) {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-black text-white/40">
          <Film className="h-8 w-8" />
          <span className="text-xs font-medium">{video.ticker}</span>
        </div>
      );
    }

    if (url) {
      return (
        <VideoPlayer url={url} isActive={isActive} muted={muted} onSetMuted={onSetMuted} />
      );
    }

    if (status?.status === 'PENDING') {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-black px-8 text-center text-white/70">
          <Loader2 className="h-8 w-8 animate-spin" />
          <p className="text-sm font-medium text-white">
            No video yet — generating this summary
          </p>
          <p className="text-xs text-white/60">This can take a moment. Please wait…</p>
        </div>
      );
    }

    return (
      <div className="flex h-full w-full items-center justify-center bg-black">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  };

  return (
    <div className="relative h-full w-full snap-start snap-always flex items-center justify-center bg-black">
      {renderMedia()}

      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-5 pt-16 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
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
              variant="secondary"
              disabled={isRemoving}
              onClick={() => {
                onUnfollow(video.ticker);
                toast.success(`Removed ${video.ticker} from watchlist`);
              }}
              className="rounded-full"
              aria-label="Remove from watchlist"
            >
              {isRemoving ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Star className="h-5 w-5 fill-current" />
              )}
            </Button>
            <span className="text-[10px] text-white/80">Following</span>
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
