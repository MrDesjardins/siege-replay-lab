import type {
  AppStatus,
  AssetStatus,
  BlueprintCalibration,
  CoachingResponse,
  DeathPatternJob,
  DeathPatternsResponse,
  DecodeDiagnostics,
  DecodeQueueStatus,
  DecodeResponse,
  EncounterResponse,
  LiveReviewResponse,
  MatchesResponse,
  NativePayload,
  ReviewResponse,
  UpdateStatus,
} from './types';
import { needsSrlToken, readSrlToken } from './lib/appToken';
import type { SetupsJob, SetupsMap, SetupsOverview } from './lib/typicalSetups';
import type {
  AimMatch,
  AimOverview,
  AimStatus,
  EngagementDetail,
  Map3D,
  OverviewFilters,
} from './aim/types';

/**
 * Same-origin by default. In `npm run dev`, Vite proxies /api to
 * http://127.0.0.1:8765. `VITE_API_BASE` exists only for unusual deployments.
 */
const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/+$/, '') ?? '';

export class ApiError extends Error {
  readonly status: number;
  /** Server error kind (for example `aim_auto_failed`), when one was sent. */
  readonly code: string | null;

  constructor(message: string, status = 0, code: string | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init?: RequestInit, attempt = 0): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (needsSrlToken(path, init?.method)) {
    const token = readSrlToken();
    if (token) headers.set('X-SRL-Token', token);
  }

  let response: Response;
  let text: string;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...init, headers });
    text = await response.text();
  } catch {
    // A connection can close mid-body. Never replay a write or an aborted poll.
    if ((init?.method ?? 'GET') === 'GET' && !init?.signal?.aborted && attempt < 2) {
      await new Promise(resolve => setTimeout(resolve, attempt ? 900 : 250));
      if (!init?.signal?.aborted) return request<T>(path, init, attempt + 1);
    }
    throw new ApiError(
      'The local Replay Lab service is unreachable. Start it on 127.0.0.1:8765, then retry.',
    );
  }

  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }

  if (!response.ok) {
    const message =
      body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
        ? body.error
        : `The service returned HTTP ${response.status}.`;
    const code = body && typeof body === 'object' && 'code' in body && typeof body.code === 'string'
      ? body.code
      : null;
    throw new ApiError(message, response.status, code);
  }

  if (body === null) {
    throw new ApiError('The service returned an empty or invalid JSON response.', response.status);
  }

  return body as T;
}

export function fetchAppStatus(): Promise<AppStatus> {
  return request<AppStatus>('/api/app/status');
}

export async function fetchHealthIdentity(): Promise<{ version: string; bootId?: string } | null> {
  try {
    const response = await fetch(`${API_BASE}/api/health`, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!response.ok) return null;
    const data = await response.json();
    return data?.ok === true && data.app === 'siege-replay-lab' && typeof data.version === 'string' ? data : null;
  } catch {
    return null;
  }
}

export function fetchAssetStatus(): Promise<AssetStatus> {
  return request<AssetStatus>('/api/app/assets');
}

export function installAssets(): Promise<AssetStatus> {
  return request<AssetStatus>('/api/app/assets/install', { method: 'POST', body: '{}' });
}

export function fetchUpdateStatus(): Promise<UpdateStatus> {
  return request<UpdateStatus>('/api/app/update');
}

export function checkForUpdates(): Promise<UpdateStatus> {
  return request<UpdateStatus>('/api/app/update/check', { method: 'POST', body: '{}' });
}

export function installUpdate(): Promise<UpdateStatus> {
  return request<UpdateStatus>('/api/app/update/install', { method: 'POST', body: '{}' });
}

export function setReplayRoot(path: string): Promise<AppStatus> {
  return request<AppStatus>('/api/app/replay-root', {
    method: 'POST',
    body: JSON.stringify({ path }),
  });
}

export function shutdownApp(): Promise<{ ok: boolean; stopping?: boolean }> {
  return request<{ ok: boolean; stopping?: boolean }>('/api/app/shutdown', {
    method: 'POST',
    body: '{}',
  });
}

export function listMatches(): Promise<MatchesResponse> {
  return request<MatchesResponse>('/api/matches');
}

export function fetchDecodeQueue(): Promise<DecodeQueueStatus> {
  return request<DecodeQueueStatus>('/api/matches/decode-queue');
}

export function startDecodeQueue(
  body: { all: true } | { matches: string[] },
): Promise<DecodeQueueStatus> {
  return request<DecodeQueueStatus>('/api/matches/decode-queue', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function fetchLiveReview(): Promise<LiveReviewResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    return await request<LiveReviewResponse>('/api/live-review', { signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) throw new ApiError('Checking for a saved round timed out. Try again.');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export function decodeMatch(id: string, files?: string[], revision?: string | null,
  options?: { revisionFile?: string | null; currentOnly?: boolean }): Promise<DecodeResponse> {
  const body = JSON.stringify({
    ...(files ? { files } : {}),
    ...(revision ? { revision } : {}),
    ...(options?.revisionFile ? { revisionFile: options.revisionFile } : {}),
    ...(options?.currentOnly ? { currentOnly: true } : {}),
  });
  return request<DecodeResponse>(`/api/matches/${encodeURIComponent(id)}/decode`, {
    method: 'POST',
    body,
  });
}

/** On request only. The service reads the replay again and never re-runs the parser. */
export function fetchDiagnostics(id: string, file: string, revision: string): Promise<DecodeDiagnostics> {
  return request<DecodeDiagnostics>(`/api/matches/${encodeURIComponent(id)}/diagnostics`, {
    method: 'POST',
    body: JSON.stringify({ file, revision }),
  });
}

export function reviewMatch(id: string, player: string, files?: readonly string[] | null): Promise<ReviewResponse> {
  const query = new URLSearchParams({ player });
  for (const file of files ?? []) query.append('file', file);
  return request<ReviewResponse>(`/api/matches/${encodeURIComponent(id)}/review?${query.toString()}`);
}

export function importEncounter(id: string, manifest: unknown): Promise<EncounterResponse> {
  return request<EncounterResponse>(`/api/matches/${encodeURIComponent(id)}/encounters`, {
    method: 'POST',
    body: JSON.stringify(manifest),
  });
}

/**
 * `files` is the exact replay-file scope of the decode this browser holds. The
 * service answers from the verified snapshot with exactly that scope, so a later
 * narrowed (or wider) decode of the same match cannot change what is served.
 */
function scopeParams(query: URLSearchParams, files?: readonly string[] | null) {
  for (const file of files ?? []) query.append('file', file);
}

export function fetchNative(id: string, round?: number, files?: readonly string[] | null): Promise<NativePayload> {
  const query = new URLSearchParams();
  if (round !== undefined) query.set('round', String(round));
  scopeParams(query, files);
  const text = query.toString();
  return request<NativePayload>(`/api/matches/${encodeURIComponent(id)}/native${text ? `?${text}` : ''}`);
}

/** Recurring deaths of one player across every analysed match (docs/DEATH_PATTERNS.md). */
export function fetchDeathPatterns(
  player: string,
  profileId?: string | null,
  signal?: AbortSignal,
): Promise<DeathPatternsResponse> {
  const query = new URLSearchParams({ player });
  if (profileId) query.set('profile', profileId);
  return request<DeathPatternsResponse>(`/api/coaching/death-patterns?${query}`, { signal });
}

/** Start the background walk over matches without a current record. */
export function startDeathPatterns(signal?: AbortSignal): Promise<DeathPatternJob> {
  return request<DeathPatternJob>('/api/coaching/death-patterns/analyse', { method: 'POST', signal });
}

/** Gadget records per map across the replay library (docs/research/TYPICAL_SETUPS.md). */
export function fetchSetupsOverview(): Promise<SetupsOverview> {
  return request<SetupsOverview>('/api/setups');
}

export function fetchSetupsMap(slug: string): Promise<SetupsMap> {
  return request<SetupsMap>(`/api/setups/${encodeURIComponent(slug)}`);
}

export function startSetups(): Promise<SetupsJob> {
  return request<SetupsJob>('/api/setups/analyse', { method: 'POST' });
}

export function fetchCoaching(
  id: string,
  player?: string | null,
  round?: number,
  files?: readonly string[] | null,
): Promise<CoachingResponse> {
  const query = new URLSearchParams();
  if (player) query.set('player', player);
  if (round !== undefined) query.set('round', String(round));
  scopeParams(query, files);
  const text = query.toString();
  const suffix = text ? `?${text}` : '';
  return request<CoachingResponse>(
    `/api/matches/${encodeURIComponent(id)}/coaching${suffix}`,
  );
}

export function fetchCalibration(
  id: string,
  map: string,
  build: string | null | undefined,
  sheet: number,
): Promise<BlueprintCalibration> {
  const query = new URLSearchParams({ map, sheet: String(sheet) });
  if (build) query.set('build', build);
  return request<BlueprintCalibration>(
    `/api/matches/${encodeURIComponent(id)}/calibration?${query.toString()}`,
  );
}

export function saveCalibration(
  id: string,
  map: string,
  build: string | null | undefined,
  sheet: number,
  world: [[number, number], [number, number]],
  pixels: [[number, number], [number, number]],
): Promise<BlueprintCalibration> {
  const query = new URLSearchParams({ map, sheet: String(sheet) });
  if (build) query.set('build', build);
  return request<BlueprintCalibration>(
    `/api/matches/${encodeURIComponent(id)}/calibration?${query.toString()}`,
    { method: 'POST', body: JSON.stringify({ world, pixels }) },
  );
}

// ---------------------------------------------------------------------------
// Aim hub (docs/AIM_API.md v1). The Aim UI goes through `aim/data.ts`, which
// swaps these for local fixtures when the URL carries ?aimFixtures=1.
// ---------------------------------------------------------------------------

export function fetchAimStatus(): Promise<AimStatus> {
  return request<AimStatus>('/api/aim/status');
}

export type AimImportBody =
  | { matches: string[]; files?: string[]; force?: boolean; auto?: boolean }
  | { all: true; force?: boolean; auto?: boolean };

export function startAimImport(body: AimImportBody): Promise<AimStatus> {
  return request<AimStatus>('/api/aim/import', { method: 'POST', body: JSON.stringify(body) });
}

export function fetchAimOverview(filters: OverviewFilters = {}): Promise<AimOverview> {
  const query = new URLSearchParams();
  if (filters.player) query.set('player', filters.player);
  if (filters.since) query.set('since', filters.since);
  if (filters.map) query.set('map', filters.map);
  const text = query.toString();
  return request<AimOverview>(`/api/aim/overview${text ? `?${text}` : ''}`);
}

export function fetchAimMatch(matchId: string, player?: string | null,
  fingerprint?: string | null): Promise<AimMatch> {
  const query = new URLSearchParams();
  if (player) query.set('player', player);
  if (fingerprint) query.set('fingerprint', fingerprint);
  const text = query.toString();
  return request<AimMatch>(`/api/aim/matches/${encodeURIComponent(matchId)}${text ? `?${text}` : ''}`);
}

export function fetchAimEngagement(id: number): Promise<EngagementDetail> {
  return request<EngagementDetail>(`/api/aim/engagements/${encodeURIComponent(id)}`);
}

export function fetchMap3D(slug: string): Promise<Map3D> {
  return request<Map3D>(`/api/aim/map3d/${encodeURIComponent(slug)}`);
}

/** A reel saved by the local service for a one-step Discord handoff. */
export interface SavedClip {
  name: string;
  path: string;
  folder: string;
  bytes: number;
  /** The file itself is on the Windows clipboard: Ctrl+V in Discord attaches it. */
  copied: boolean;
  /** Explorer opened on the clips folder with the file selected. */
  revealed: boolean;
}

/** Save a recorded reel to the clips folder, copy it as a file and show it in Explorer. */
export function saveClip(blob: Blob, stem: string): Promise<SavedClip> {
  const type = blob.type.split(';')[0].trim().toLowerCase();
  return request<SavedClip>('/api/app/clips', {
    method: 'POST',
    body: blob,
    headers: { 'Content-Type': type === 'video/webm' ? 'video/webm' : 'video/mp4', 'X-SRL-Clip-Name': stem },
  });
}

export function copyClip(name: string): Promise<SavedClip> {
  return request<SavedClip>('/api/app/clips/copy', { method: 'POST', body: JSON.stringify({ name }) });
}

export function revealClip(name: string): Promise<SavedClip> {
  return request<SavedClip>('/api/app/clips/reveal', { method: 'POST', body: JSON.stringify({ name }) });
}
