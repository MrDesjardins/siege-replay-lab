export const LIVE_HREF = '#live';
export const LIVE_POLL_MS = 4_000;

export function isLiveHash(hash: string): boolean {
  return /^#live\/?(?:\?|$)/.test(hash);
}

/** Schedule from the end of a check so slow decodes never pile up. */
export function createLivePoller(check: () => Promise<void>, interval = LIVE_POLL_MS) {
  let enabled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active: Promise<void> | undefined;

  function schedule() {
    clearTimeout(timer);
    if (enabled) timer = setTimeout(() => void run(), interval);
  }

  function run(): Promise<void> {
    clearTimeout(timer);
    if (!active) {
      active = Promise.resolve().then(check).finally(() => {
        active = undefined;
        schedule();
      });
    }
    return active;
  }

  return {
    checkNow: run,
    setWatching(watching: boolean) {
      if (enabled === watching) return;
      enabled = watching;
      if (enabled) void run();
      else clearTimeout(timer);
    },
  };
}
