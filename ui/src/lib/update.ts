import type { UpdateState, UpdateStatus } from '../types';

/**
 * Pure presentation logic for the GitHub Releases updater. Kept out of the
 * component so the banner state, wording and reconnect decision are testable
 * without React or a running server.
 */

export type UpdatePhase = 'hidden' | 'available' | 'installing' | 'error';

export const RECONNECT_GIVE_UP_MS = 120_000;

export function discoveryRetryDelay(error: unknown, failures: number): number | null {
  if (error && typeof error === 'object' && 'status' in error && error.status === 404) return null;
  return Math.min(30_000, 2000 * 2 ** Math.min(failures, 4));
}

export function serviceRestarted(bootId: string | undefined, installingVersion: string | null | undefined,
  health: { bootId?: string; version: string } | null): boolean {
  if (!health) return false;
  if (bootId && health.bootId) return bootId !== health.bootId;
  return Boolean(installingVersion && health.version !== installingVersion);
}

export function isInstalling(state: UpdateState | undefined): boolean {
  return state === 'downloading' || state === 'verifying' || state === 'launching';
}

/**
 * A startup check runs in the background on the server. While it is still
 * idle or checking, the UI keeps polling so a completed check can show the
 * banner without a reload. The poll stops once the state is final.
 */
export function shouldPollUpdate(status: UpdateStatus | null): boolean {
  return status?.state === 'idle' || status?.state === 'checking';
}

/** Which action a Retry button should repeat: install only when the server
 * reports the cached release as installable, otherwise re-check. */
export function updateRetryAction(status: UpdateStatus | null): 'install' | 'check' {
  return status?.installable ? 'install' : 'check';
}

export function updatePhase(status: UpdateStatus | null): UpdatePhase {
  if (!status) return 'hidden';
  if (status.state === 'available') return 'available';
  if (isInstalling(status.state)) return 'installing';
  if (status.state === 'error') return 'error';
  return 'hidden';
}

function withV(version: string | null | undefined): string {
  if (!version) return '';
  return version.startsWith('v') ? version : `v${version}`;
}

export function updateHeadline(status: UpdateStatus): string {
  const latest = status.latest?.version ?? '';
  const current = status.currentVersion;
  if (!latest) return `Update available (you have ${withV(current)})`;
  return `Update available: ${withV(latest)} (you have ${withV(current)})`;
}

export function updateProgressPercent(status: UpdateStatus): number | null {
  const progress = status.progress;
  if (!progress || !Number.isFinite(progress.total) || progress.total <= 0) return null;
  const done = Number.isFinite(progress.done) ? Math.max(0, progress.done) : 0;
  return Math.min(100, Math.round((done / progress.total) * 100));
}

export function updateProgressLabel(status: UpdateStatus): string {
  if (status.state === 'verifying') return 'Verifying the download…';
  if (status.state === 'launching') return 'Installing… the app will restart.';
  const progress = status.progress;
  if (progress && progress.total > 0) {
    return `Downloading update… ${progress.done} of ${progress.total} bytes`;
  }
  return 'Downloading update…';
}

export function checkMessage(status: UpdateStatus | null): string {
  if (!status) return '';
  if (status.state === 'up_to_date') return "You're up to date";
  if (status.state === 'disabled_dev') return 'Update checks are disabled for this development build.';
  if (status.state === 'error') return status.error ?? 'The update check failed.';
  if (status.state === 'available') return updateHeadline(status);
  if (status.state === 'checking') return 'Checking for updates…';
  if (isInstalling(status.state)) return updateProgressLabel(status);
  return '';
}

export type ReconnectDecision = 'reload' | 'waiting' | 'give_up';

export function reconnectDecision(elapsedMs: number, serverHealthy: boolean): ReconnectDecision {
  if (serverHealthy) return 'reload';
  if (Number.isFinite(elapsedMs) && elapsedMs >= RECONNECT_GIVE_UP_MS) return 'give_up';
  return 'waiting';
}
