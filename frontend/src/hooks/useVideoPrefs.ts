import { useCallback, useState } from 'react';

const MUTED_KEY = 'mb:video-muted';
const SCROLL_HINT_KEY = 'mb:video-scroll-hint-seen';

const readBool = (key: string, fallback: boolean): boolean => {
  if (typeof window === 'undefined') return fallback;
  const raw = window.localStorage.getItem(key);
  if (raw === null) return fallback;
  return raw === '1';
};

const writeBool = (key: string, value: boolean) => {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(key, value ? '1' : '0');
};

export function useVideoPrefs() {
  const [muted, setMutedState] = useState<boolean>(() => readBool(MUTED_KEY, false));
  const [scrollHintSeen, setScrollHintSeen] = useState<boolean>(() =>
    readBool(SCROLL_HINT_KEY, false)
  );

  const setMuted = useCallback((value: boolean) => {
    writeBool(MUTED_KEY, value);
    setMutedState(value);
  }, []);

  const markScrollHintSeen = useCallback(() => {
    writeBool(SCROLL_HINT_KEY, true);
    setScrollHintSeen(true);
  }, []);

  return { muted, setMuted, scrollHintSeen, markScrollHintSeen };
}
