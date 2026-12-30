/**
 * Generates surface textures off the main thread, a few at once. They are pure pixel data,
 * so a worker's result is the same as `surface()` here. Without workers, or when one fails,
 * the floor build generates what is missing itself, one texture per slice.
 */
import { adoptSurface, hasSurface, type Surface, type SurfaceName } from './textures.ts';

const POOL = 3;
/** Workers are closed this long after the last texture, to give their memory back. */
const LINGER_MS = 4000;

const pending = new Map<SurfaceName, { done: Promise<void>; finish(): void }>();
const queue: SurfaceName[] = [];
const idle: Worker[] = [];
const busy = new Map<Worker, SurfaceName>();
let broken = false;
let closing: ReturnType<typeof setTimeout> | undefined;

function settle(name: SurfaceName) {
  pending.get(name)?.finish();
  pending.delete(name);
}

function fail() {
  broken = true;
  [...idle, ...busy.keys()].forEach(worker => worker.terminate());
  idle.length = 0;
  busy.clear();
  queue.length = 0;
  [...pending.keys()].forEach(settle);
}

function spawn() {
  const worker = new Worker(new URL('./surfaceWorker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (event: MessageEvent<{ name: SurfaceName; surface: Surface }>) => {
    adoptSurface(event.data.name, event.data.surface);
    busy.delete(worker);
    idle.push(worker);
    settle(event.data.name);
    pump();
  };
  worker.onerror = fail;
  return worker;
}

function pump() {
  clearTimeout(closing);
  while (queue.length && (idle.length || busy.size < POOL)) {
    let worker: Worker;
    try { worker = idle.pop() ?? spawn(); } catch { fail(); return; }
    const name = queue.shift()!;
    busy.set(worker, name);
    worker.postMessage(name);
  }
  if (!busy.size) closing = setTimeout(() => idle.splice(0).forEach(worker => worker.terminate()), LINGER_MS);
}

/** Resolves once every named surface is cached or has to be generated here after all. */
export function warmSurfaces(names: readonly SurfaceName[]): Promise<void> {
  if (broken || typeof Worker === 'undefined') return Promise.resolve();
  const waits = names.filter(name => !hasSurface(name)).map(name => {
    let entry = pending.get(name);
    if (!entry) {
      let finish = () => {};
      pending.set(name, entry = { done: new Promise<void>(resolve => { finish = resolve; }), finish: () => finish() });
      queue.push(name);
    }
    return entry.done;
  });
  pump();
  return Promise.all(waits).then(() => undefined);
}
