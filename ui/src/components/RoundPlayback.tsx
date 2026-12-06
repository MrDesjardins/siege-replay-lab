import { useEffect, useRef, useState } from 'react';

export function RoundPlayback({ time, start, end, onTime }: {
  time: number; start: number; end: number; onTime: (value: number) => void;
}) {
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const cursor = useRef(time);
  useEffect(() => { cursor.current = time; }, [time]);
  useEffect(() => {
    if (!playing) return;
    let previous: number | null = null;
    let id = requestAnimationFrame(function tick(now) {
      if (previous !== null) {
        const next = Math.min(end, cursor.current + (now - previous) * speed / 1000);
        cursor.current = next;
        onTime(next);
        if (next >= end) { setPlaying(false); return; }
      }
      previous = now;
      id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, [playing, end, speed, onTime]);
  const active = playing && time < end;
  return <div className="blueprint__tools" aria-label="Track playback">
    <button type="button" className="btn btn--ghost" onClick={() => {
      if (active) setPlaying(false);
      else { if (time >= end) onTime(start); setPlaying(true); }
    }}>{active ? 'Pause tracks' : 'Play tracks'}</button>
    <label>Round time <input type="range" min={start} max={end} step="any" value={time}
      onChange={e => { setPlaying(false); onTime(Number(e.target.value)); }} /> {time.toFixed(2)} s</label>
    <label>Speed <select value={speed} onChange={e => setSpeed(Number(e.target.value))}>
      <option value={0.5}>½×</option><option value={1}>1×</option><option value={2}>2×</option>
    </select></label>
  </div>;
}
