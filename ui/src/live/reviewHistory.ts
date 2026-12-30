export interface ReviewMoment {
  t: number | null;
  tick: number | null;
}

interface Entry extends ReviewMoment {
  id: string;
  hash: string;
  scope: string;
}

const KEY = 'siegeReviewMoment';
const LIMIT = 256;

/** One checkpoint per browser entry. In-tab traversal can recover even the
 * frames since the last checkpoint; reload uses the bounded history writes. */
export function createReviewHistory(browser: Pick<Window, 'history' | 'location'>) {
  const recent = new Map<string, Entry>();
  let active: Entry | null = null;

  function read(hash: string) {
    const saved = browser.history.state?.[KEY] as Entry | undefined;
    return saved?.hash === hash && typeof saved.id === 'string' ? saved : null;
  }

  function newId() {
    return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}:${Math.random()}`;
  }

  function checkpoint() {
    if (!active || browser.location.hash !== active.hash || read(active.hash)?.id !== active.id) return;
    const saved = read(active.hash)!;
    if (saved.t === active.t && saved.tick === active.tick) return;
    write(active);
  }

  function write(entry: Entry) {
    // Same URL: keep the original deep-link seed and any unrelated history state.
    try { browser.history.replaceState({ ...browser.history.state, [KEY]: entry }, ''); } catch { /* Browser quota or inactive document. */ }
  }

  return {
    movedWithinHash(hash: string) {
      return active?.hash === hash && read(hash)?.id !== active.id;
    },
    restore(hash: string, scope: string): ReviewMoment | null {
      if (browser.location.hash !== hash) return null;
      const saved = read(hash);
      const latest = saved && (recent.get(saved.id) ?? saved);
      return latest?.scope === scope ? { t: latest.t, tick: latest.tick } : null;
    },
    open(hash: string, scope: string, moment: ReviewMoment) {
      if (browser.location.hash !== hash) return;
      const saved = read(hash);
      if (saved && saved.scope === scope) {
        active = recent.get(saved.id) ?? saved;
      } else {
        // A touched entry keeps its id but has no moment yet, so take this one.
        active = { ...moment, id: saved?.scope === '' ? saved.id : newId(), hash, scope };
        write(active);
      }
    },
    /** Stable identity for the current history entry, created before its scope is known. */
    touch(hash: string) {
      if (browser.location.hash !== hash) return null;
      const saved = read(hash);
      if (saved) return saved.id;
      const entry: Entry = { id: newId(), hash, scope: '', t: null, tick: null };
      write(entry);
      return entry.id;
    },
    /** Carry this entry to its rewritten URL. `moment` overrides what was last captured. */
    retarget(hash: string, moment: Partial<ReviewMoment> = {}) {
      if (browser.location.hash !== hash) return null;
      const saved = browser.history.state?.[KEY] as Entry | undefined;
      if (!saved || typeof saved.id !== 'string') return null;
      const latest = recent.get(saved.id) ?? (active?.id === saved.id ? active : saved);
      const updated = { ...latest, ...moment, hash };
      if (active?.id === updated.id) active = updated;
      if (recent.has(updated.id)) recent.set(updated.id, updated);
      write(updated);
      return updated.id;
    },
    entryId(hash = browser.location.hash) {
      return typeof hash === 'string' ? read(hash)?.id ?? null : null;
    },
    capture(moment: Partial<ReviewMoment>) {
      if (!active || browser.location.hash !== active.hash || read(active.hash)?.id !== active.id) return;
      if ((moment.t === undefined || active.t === moment.t) && (moment.tick === undefined || active.tick === moment.tick)) return;
      active = { ...active, ...moment };
      recent.delete(active.id);
      recent.set(active.id, active);
      if (recent.size > LIMIT) recent.delete(recent.keys().next().value!);
    },
    checkpoint,
    leave() { active = null; },
  };
}
