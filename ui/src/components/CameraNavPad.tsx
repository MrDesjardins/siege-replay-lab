import { useEffect, useRef, type MutableRefObject } from 'react';
import './CameraNavPad.css';

export interface CameraNavActions {
  rotateLeft: () => void;
  rotateRight: () => void;
  tiltUp: () => void;
  tiltDown: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  topView: () => void;
  fitView: () => void;
  northUp: () => void;
}

export interface CameraNavPadProps {
  /** Latest actions for the wired camera. Read on click, so it may change per render. */
  actionsRef: MutableRefObject<CameraNavActions | null>;
  /** Map north's screen angle in degrees clockwise from up. Polled so the compass rotates with the camera. */
  getCompassAngle?: () => number;
  /** Where the pad sits inside a positioned stage. */
  placement?: 'top-right' | 'center-right';
  /** Accessible name prefix, e.g. "Aim view". */
  label?: string;
}

interface ControlSpec {
  key: keyof CameraNavActions;
  title: string;
  icon: React.ReactNode;
}

const ICON_STROKE = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

const ROTATE_LEFT = <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path {...ICON_STROKE} d="M3.2 8a4.8 4.8 0 1 0 1.5-3.5M3 3.2V7h3.8" /></svg>;
const ROTATE_RIGHT = <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path {...ICON_STROKE} d="M12.8 8a4.8 4.8 0 1 1-1.5-3.5M13 3.2V7H9.2" /></svg>;
const TILT_UP = <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path {...ICON_STROKE} d="M8 12.5 4 7.5h8L8 12.5ZM8 4.6v-.1" /><path {...ICON_STROKE} d="M8 2.5v2" /></svg>;
const TILT_DOWN = <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path {...ICON_STROKE} d="M8 3.5l4 5H4l4-5ZM8 11.4v.1" /><path {...ICON_STROKE} d="M8 13.5v-2" /></svg>;
const ZOOM_IN = <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="7" cy="7" r="4.2" {...ICON_STROKE} /><path {...ICON_STROKE} d="M10.2 10.2 14 14M5 7h4M7 5v4" /></svg>;
const ZOOM_OUT = <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="7" cy="7" r="4.2" {...ICON_STROKE} /><path {...ICON_STROKE} d="M10.2 10.2 14 14M5 7h4" /></svg>;
const TOP_VIEW = <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path {...ICON_STROKE} d="M2.5 5.5 8 2.5l5.5 3L8 8.5l-5.5-3ZM2.5 8 8 11l5.5-3M2.5 10.5 8 13.5l5.5-3" /></svg>;
const FIT_VIEW = <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path {...ICON_STROKE} d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" /></svg>;

const BUTTONS: ControlSpec[] = [
  { key: 'rotateLeft', title: 'Rotate view left 45°', icon: ROTATE_LEFT },
  { key: 'rotateRight', title: 'Rotate view right 45°', icon: ROTATE_RIGHT },
  { key: 'tiltUp', title: 'Tilt view up 15°', icon: TILT_UP },
  { key: 'tiltDown', title: 'Tilt view down 15°', icon: TILT_DOWN },
  { key: 'zoomIn', title: 'Zoom in', icon: ZOOM_IN },
  { key: 'zoomOut', title: 'Zoom out', icon: ZOOM_OUT },
  { key: 'topView', title: 'Top view', icon: TOP_VIEW },
  { key: 'fitView', title: 'Fit / reset view', icon: FIT_VIEW },
];

export function CameraNavPad({ actionsRef, getCompassAngle, placement = 'top-right', label = 'View' }: CameraNavPadProps) {
  const needle = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!getCompassAngle) return undefined;
    let frame = 0;
    const tick = () => {
      const angle = getCompassAngle();
      if (needle.current && Number.isFinite(angle)) needle.current.style.transform = `rotate(${angle}deg)`;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [getCompassAngle]);

  const run = (key: keyof CameraNavActions) => () => actionsRef.current?.[key]?.();

  return (
    <div className={`camera-nav-pad camera-nav-pad--${placement}`} role="group" aria-label={`${label} navigation`}>
      <div className="camera-nav-pad__grid">
        {BUTTONS.map(({ key, title, icon }) => (
          <button key={key} type="button" title={title} aria-label={title} onClick={run(key)}>{icon}</button>
        ))}
      </div>
      <button type="button" className="camera-nav-pad__compass" title="Turn so map north is up" aria-label="Turn so map north is up"
        onClick={run('northUp')}>
        <span ref={needle} className="camera-nav-pad__needle" aria-hidden="true">
          <span className="camera-nav-pad__north">N</span>
        </span>
      </button>
    </div>
  );
}
