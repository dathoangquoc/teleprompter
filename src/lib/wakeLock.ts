import { useEffect } from 'react';

export function useScreenWakeLock() {
  useEffect(() => {
    if (!navigator.wakeLock) return;

    let disposed = false;
    let pending = false;
    let sentinel: WakeLockSentinel | undefined;
    const acquire = async () => {
      if (disposed || pending || (sentinel && !sentinel.released) || document.visibilityState !== 'visible') return;
      pending = true;
      try {
        const lock = await navigator.wakeLock.request('screen');
        if (disposed || document.visibilityState !== 'visible') await lock.release();
        else sentinel = lock;
      } catch {
        // Playback still works when battery, permission, or browser policy denies wake lock.
      } finally {
        pending = false;
      }
    };

    void acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', acquire);
      if (sentinel) void sentinel.release().catch(() => {});
    };
  }, []);
}
