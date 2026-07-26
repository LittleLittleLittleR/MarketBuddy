import { supabase } from '@/lib/supabase';
import type { VideoFeedEntry, VideoStatusResponse } from '@/types/video';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

const authHeaders = async () => {
  const { data: { session } } = await supabase.auth.getSession();
  return { Authorization: `Bearer ${session?.access_token}` };
};

// Feed of every ready daily video across tracked tickers (Reels-style feed)
export const fetchVideoFeed = async (): Promise<VideoFeedEntry[]> => {
  try {
    const response = await fetch(`${API_BASE_URL}/api/videos`, {
      headers: await authHeaders(),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(
        `Failed to fetch video feed (${response.status} ${response.statusText}): ${body}`
      );
    }

    const data = await response.json();
    return data.videos ?? [];
  } catch (error) {
    console.error('Error fetching video feed:', error);
    throw error;
  }
};

// Latest video for a single ticker; may return PENDING while it's being generated
export const fetchLatestVideo = async (ticker: string): Promise<VideoStatusResponse> => {
  try {
    const response = await fetch(`${API_BASE_URL}/api/videos/${encodeURIComponent(ticker)}/latest`, {
      headers: await authHeaders(),
    });

    if (!response.ok) {
      return { url: null, status: 'PENDING' };
    }

    return response.json();
  } catch (error) {
    console.error('Error fetching latest video:', error);
    return { url: null, status: 'PENDING' };
  }
};