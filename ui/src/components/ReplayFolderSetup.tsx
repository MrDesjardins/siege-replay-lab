import { useEffect, useState } from 'react';
import { setReplayRoot } from '../api';
import type { AppStatus } from '../types';

function messageOf(error: unknown): string {
  return error instanceof Error && error.message ? error.message : String(error);
}

const SOURCE_LABEL: Record<NonNullable<AppStatus['replayRootSource']>, string> = {
  cli: 'command line',
  env: 'environment variable',
  config: 'saved setting',
  auto: 'automatic detection',
};

export interface ReplayFolderSetupProps {
  status: AppStatus;
  onChanged: (status: AppStatus) => void;
}

export function ReplayFolderSetup({ status, onChanged }: ReplayFolderSetupProps) {
  const [path, setPath] = useState(status.replayRoot ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status.replayRoot) setPath(status.replayRoot);
  }, [status.replayRoot]);

  const apply = async (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) {
      setError('Paste the path to your MatchReplay folder first.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const next = await setReplayRoot(trimmed);
      onChanged(next);
    } catch (exc) {
      setError(messageOf(exc));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel replay-setup" aria-labelledby="replay-setup-title">
      <div className="panel__head">
        <div>
          <p className="eyebrow">Replay folder</p>
          <h2 id="replay-setup-title">Find your saved rounds</h2>
        </div>
      </div>
      <p className="replay-setup__lede">
        Siege Replay Lab reads the round files Siege saves after a match. Point it at the
        <code>MatchReplay</code> folder; the app only reads from it and never changes your replays.
      </p>
      <p className="panel__hint">
        Usually under <code>Ubisoft Game Launcher\\games\\Tom Clancy&apos;s Rainbow Six Siege X\\MatchReplay</code>
        {' '}or a Steam library&apos;s <code>steamapps\\common</code> folder.
      </p>

      {status.candidates.length > 0 && (
        <div className="replay-setup__candidates">
          <h3>Detected folders</h3>
          <div className="replay-setup__list">
            {status.candidates.map((candidate) => (
              <button
                key={candidate}
                type="button"
                className="replay-setup__candidate"
                disabled={busy}
                onClick={() => void apply(candidate)}
                title={candidate}
              >
                {candidate}
              </button>
            ))}
          </div>
        </div>
      )}

      <label className="replay-setup__field">
        <span>Folder path</span>
        <input
          type="text"
          value={path}
          spellCheck={false}
          placeholder="C:\\Program Files (x86)\\Ubisoft\\...\\MatchReplay"
          onChange={(event) => setPath(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void apply(path);
          }}
        />
      </label>

      {status.replayRoot && !status.replayRootOk && (
        <p className="panel__hint panel__hint--warn">
          The saved folder <code>{status.replayRoot}</code> is unavailable. Choose another folder below.
        </p>
      )}
      {status.replayRoot && status.replayRootOk && (
        <p className="panel__hint">
          Currently using <code>{status.replayRoot}</code>
          {status.replayRootSource ? ` (${SOURCE_LABEL[status.replayRootSource]})` : ''}.
        </p>
      )}
      {error && <p className="panel__hint panel__hint--warn" role="alert">{error}</p>}

      <div className="replay-setup__actions">
        <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void apply(path)}>
          {busy ? 'Checking…' : 'Use this folder'}
        </button>
      </div>
    </section>
  );
}

export interface ReplayFolderDialogProps extends ReplayFolderSetupProps {
  onClose: () => void;
}

export function ReplayFolderDialog({ status, onChanged, onClose }: ReplayFolderDialogProps) {
  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal replay-setup-modal" role="dialog" aria-modal="true" aria-label="Replay folder">
        <button type="button" className="btn btn--ghost replay-setup-modal__close" onClick={onClose}>
          Close
        </button>
        <ReplayFolderSetup status={status} onChanged={onChanged} />
      </div>
    </div>
  );
}
