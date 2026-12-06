import { useEffect, useRef, useSyncExternalStore } from 'react';

/**
 * Shared playback clock. The 3D scene reads it every frame without React
 * re-renders; DOM controls subscribe with useClock().
 */
export class PlaybackClock {
  t: number;
  playing = false;
  speed = 1;
  private listeners = new Set<() => void>();
  private version = 0;

  constructor(
    public t0: number,
    public t1: number,
    start = t0,
  ) {
    this.t = start;
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  getVersion = () => this.version;

  private emit() {
    this.version += 1;
    this.listeners.forEach((fn) => fn());
  }

  seek(t: number) {
    this.t = Math.max(this.t0, Math.min(this.t1, t));
    this.emit();
  }

  setPlaying(playing: boolean) {
    if (playing && this.t >= this.t1 - 1e-3) this.t = this.t0;
    this.playing = playing;
    this.emit();
  }

  setSpeed(speed: number) {
    this.speed = speed;
    this.emit();
  }

  advance(dt: number) {
    if (!this.playing) return;
    const next = this.t + dt * this.speed;
    if (next >= this.t1) {
      this.t = this.t1;
      this.playing = false;
    } else {
      this.t = next;
    }
    this.emit();
  }
}

export function useClock(clock: PlaybackClock) {
  useSyncExternalStore(clock.subscribe, clock.getVersion);
  return clock;
}

/** Drives the clock from requestAnimationFrame while playing. */
export function useClockDriver(clock: PlaybackClock) {
  const raf = useRef<number | null>(null);
  useEffect(() => {
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (clock.playing) clock.advance(dt);
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
    };
  }, [clock]);
}
