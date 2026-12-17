import { useCallback, useState, type ReactNode } from 'react';
import { copyClip, revealClip, saveClip, type SavedClip } from '../api';

/**
 * One-step Discord handoff shared by the 3D team recap and the enemy 2D reel.
 *
 * Browsers cannot copy a video file or open the Downloads folder, so the local
 * service saves the reel to `Videos\Siege Replay Lab`, puts the file on the
 * Windows clipboard (Ctrl+V in Discord attaches it) and opens Explorer with it
 * selected for dragging. Without the service (no session token, another OS
 * or an error) the reel downloads through the browser as before.
 */
type HandoffState =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'saved'; clip: SavedClip; note?: string; error?: boolean }
  | { kind: 'downloaded'; file: File; note?: string; reason: string };

export function useClipHandoff(title: string, buttonClass = 'recap-button') {
  const [state, setState] = useState<HandoffState>({ kind: 'idle' });

  const deliver = useCallback(async (blob: Blob, stem: string, extension: string) => {
    setState({ kind: 'saving' });
    try {
      const clip = await saveClip(blob, stem);
      setState({ kind: 'saved', clip });
    } catch (reason) {
      const file = new File([blob], `${stem}.${extension}`, { type: blob.type });
      downloadClipFile(file);
      setState({ kind: 'downloaded', file, reason: errorMessage(reason) });
    }
  }, []);

  const reset = useCallback(() => setState({ kind: 'idle' }), []);

  const copyAgain = async (clip: SavedClip) => {
    try {
      const next = await copyClip(clip.name);
      setState({ kind: 'saved', clip: { ...clip, copied: next.copied, revealed: false },
        note: next.copied ? 'Copied again. Press Ctrl+V in Discord.' : 'Windows refused the clipboard. Drag the file from the folder instead.', error: !next.copied });
    } catch (reason) {
      setState({ kind: 'saved', clip, note: errorMessage(reason), error: true });
    }
  };

  const showInFolder = async (clip: SavedClip) => {
    try {
      const next = await revealClip(clip.name);
      setState({ kind: 'saved', clip: { ...clip, revealed: next.revealed },
        note: next.revealed ? 'Explorer is open with the video selected.' : 'Explorer could not be opened.', error: !next.revealed });
    } catch (reason) {
      setState({ kind: 'saved', clip, note: errorMessage(reason), error: true });
    }
  };

  const shareSheet = async (file: File) => {
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title });
        setState({ kind: 'downloaded', file, reason: '', note: 'Video sent to the share sheet.' });
        return;
      }
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === 'AbortError') return;
    }
    setState({ kind: 'downloaded', file, reason: '', note: 'This browser has no share sheet for video files.' });
  };

  let panel: ReactNode = null;
  if (state.kind === 'saving') {
    panel = <span role="status">Saving the video for Discord…</span>;
  } else if (state.kind === 'saved') {
    const { clip } = state;
    panel = <div className="clip-handoff" role="group" aria-label="Send the video to Discord">
      <span role={state.error ? 'alert' : 'status'} className="clip-handoff__message">
        {state.note ?? (clip.copied
          ? <><strong>Copied.</strong> Press Ctrl+V in Discord to attach it{clip.revealed ? ', or drag it from the Explorer window that opened.' : '.'}</>
          : clip.revealed ? <>Saved. Drag it into Discord from the Explorer window that opened.</>
            : <>Saved. Use <strong>Show in folder</strong>, then drag it into Discord.</>)}
      </span>
      <button type="button" className={buttonClass} onClick={() => void copyAgain(clip)}>Copy video</button>
      <button type="button" className={buttonClass} onClick={() => void showInFolder(clip)}>Show in folder</button>
      <code className="clip-handoff__path" title={clip.path}>{clip.path}</code>
    </div>;
  } else if (state.kind === 'downloaded') {
    const { file } = state;
    panel = <div className="clip-handoff" role="group" aria-label="Send the video to Discord">
      <span role="status" className="clip-handoff__message">
        {state.note ?? <>Downloaded <strong>{file.name}</strong>. Open Downloads (Ctrl+J in Edge or Chrome), choose <strong>Show in folder</strong>, then drag it into Discord.</>}
        {state.reason ? <> The app could not save it to the clips folder: {state.reason}</> : null}
      </span>
      <button type="button" className={buttonClass} onClick={() => downloadClipFile(file)}>Download again</button>
      <button type="button" className={buttonClass} onClick={() => void shareSheet(file)}>Share…</button>
    </div>;
  }

  return { deliver, reset, busy: state.kind === 'saving', active: state.kind !== 'idle', panel };
}

function errorMessage(reason: unknown): string {
  return reason instanceof Error ? reason.message : 'The local service did not answer.';
}

export function downloadClipFile(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** `siege-<map slug>-r<round>-<kind>`, the stem both reels save under. */
export function clipStem(map: string, round: number, kind: string): string {
  const slug = map.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'replay';
  return `siege-${slug}-r${round}-${kind}`;
}
