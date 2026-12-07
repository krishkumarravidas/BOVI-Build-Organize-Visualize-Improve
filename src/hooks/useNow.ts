import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { toDateKey } from '@/lib/dates';

/**
 * "Now" for screens that stay mounted (tabs): refreshed when the screen comes into view, when the
 * app returns to the foreground, and just after midnight, so "today" never sticks at an old date.
 */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  const refresh = useCallback(() => {
    setNow((prev) => {
      const next = new Date();
      // Keep the same object within a minute so screens don't re-render for nothing.
      return next.getTime() - prev.getTime() < 60_000 && toDateKey(next) === toDateKey(prev) ? prev : next;
    });
  }, []);

  useFocusEffect(refresh);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  // Tick over at midnight while the screen is open.
  useEffect(() => {
    const t = new Date(now);
    t.setHours(24, 0, 5, 0);
    const timer = setTimeout(refresh, Math.max(1_000, t.getTime() - now.getTime()));
    return () => clearTimeout(timer);
  }, [now, refresh]);

  return now;
}
