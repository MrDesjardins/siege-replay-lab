import type { AssetStatus } from '../types';

/**
 * Pure presentation logic for the first-run Ubisoft asset installer. Kept out
 * of the component so progress wording is testable without React.
 */

export type AssetPhase = 'hidden' | 'prompt' | 'downloading' | 'done' | 'error';

export function assetPhase(status: AssetStatus | null, started = false): AssetPhase {
  if (!status) return 'hidden';
  if (status.state === 'downloading') return 'downloading';
  if (status.state === 'ready') return started ? 'done' : 'hidden';
  if (status.state === 'error') return 'error';
  return 'prompt';
}

export function assetProgressLabel(status: AssetStatus): string {
  const { done, total, current } = status.progress;
  const safeTotal = Number.isFinite(total) && total > 0 ? total : 0;
  const safeDone = Number.isFinite(done) ? Math.max(0, Math.min(done, safeTotal || done)) : 0;
  const percent = safeTotal > 0 ? Math.min(100, Math.round((safeDone / safeTotal) * 100)) : 0;
  const suffix = current ? ` · ${current}` : '';
  return safeTotal > 0
    ? `${safeDone} of ${safeTotal} files (${percent}%)${suffix}`
    : `Preparing download…${suffix}`;
}

export function assetCountLabel(status: AssetStatus): string {
  return `${status.blueprints.have}/${status.blueprints.expected} map sheets · `
    + `${status.operators.have}/${status.operators.expected} operator icons`;
}

export function assetDownloadSize(status: AssetStatus): string {
  const missing = Math.max(0, status.blueprints.expected - status.blueprints.have)
    + Math.max(0, status.operators.expected - status.operators.have);
  return missing > 0 ? `${missing} file${missing === 1 ? '' : 's'}` : 'assets';
}
