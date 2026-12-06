import type { DecodeResponse, EncounterResponse, MatchesResponse, ReviewResponse } from './types';

/**
 * Same-origin by default. In `npm run dev`, Vite proxies /api to
 * http://127.0.0.1:8765. `VITE_API_BASE` exists only for unusual deployments.
 */
const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/+$/, '') ?? '';

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
      ...init,
    });
  } catch {
    throw new ApiError(
      'The local Replay Lab service is unreachable. Start it on 127.0.0.1:8765, then retry.',
    );
  }

  const text = await response.text();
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
    throw new ApiError(message, response.status);
  }

  if (body === null) {
    throw new ApiError('The service returned an empty or invalid JSON response.', response.status);
  }

  return body as T;
}

export function listMatches(): Promise<MatchesResponse> {
  return request<MatchesResponse>('/api/matches');
}

export function decodeMatch(id: string, files?: string[]): Promise<DecodeResponse> {
  const body = files ? JSON.stringify({ files }) : '{}';
  return request<DecodeResponse>(`/api/matches/${encodeURIComponent(id)}/decode`, {
    method: 'POST',
    body,
  });
}

export function reviewMatch(id: string, player: string): Promise<ReviewResponse> {
  return request<ReviewResponse>(
    `/api/matches/${encodeURIComponent(id)}/review?player=${encodeURIComponent(player)}`,
  );
}

export function importEncounter(id: string, manifest: unknown): Promise<EncounterResponse> {
  return request<EncounterResponse>(`/api/matches/${encodeURIComponent(id)}/encounters`, {
    method: 'POST',
    body: JSON.stringify(manifest),
  });
}
