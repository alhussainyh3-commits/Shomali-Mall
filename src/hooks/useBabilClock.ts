import { useEffect, useState } from 'react';

export function useBabilClock(intervalMs: number = 15_000): Date {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const tick = () => setNow(new Date());
    const timerId = window.setInterval(tick, intervalMs);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(timerId);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [intervalMs]);

  return now;
}
