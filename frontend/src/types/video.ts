export type VideoStatus = 'READY' | 'PENDING';

export interface VideoStatusResponse {
  url: string | null;
  status: VideoStatus;
}

export interface VideoFeedEntry {
  ticker: string;
  url: string;
}

export interface VideoFeedItem {
  ticker: string;
  company_name: string;
  current_price: number | null;
  change_percent: number | null;
}
