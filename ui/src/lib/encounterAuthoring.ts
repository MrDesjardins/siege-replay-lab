/**
 * Guided authoring for `siege-encounter/1`.
 *
 * Everything here is a local draft: clock anchors are author-provided
 * observations, and the spatial sample is a manual assertion. Nothing is read
 * from the replay automatically and no file path enters the manifest.
 */

export type AuthorPhase = 'action' | 'prep' | 'post_plant';

export interface AuthorAnchor {
  source: number;
  canonical: number;
  provenance: string;
  uncertainty: number;
}

export interface AuthorAnnotation {
  actor: string;
  x: number;
  y: number;
  floor: number;
  windowStart: number;
  windowEnd: number;
  t: number | null;
  uncertainty: number;
}

export interface AuthorVideo {
  label: string;
  mimeType: string;
  clipStart: number;
  clipEnd: number;
  canonicalStart: number;
  canonicalEnd: number;
}

export interface AuthoringInput {
  matchId: string;
  map: string;
  build: string;
  round: number;
  eventIndex: number;
  phase: AuthorPhase;
  direction: 'down' | 'up';
  description?: string;
  anchors: AuthorAnchor[];
  annotation: AuthorAnnotation | null;
  video: AuthorVideo | null;
  eventFacts?: Record<string, unknown>;
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function buildEncounterManifest(input: AuthoringInput):
  { ok: true; manifest: Record<string, unknown> } | { ok: false; issues: string[] } {
  const issues: string[] = [];
  if (!input.matchId.trim()) issues.push('Match id is missing.');
  if (!input.map.trim()) issues.push('The decoded map name is required.');
  if (!input.build.trim()) issues.push('The decoded build is required.');
  if (!Number.isSafeInteger(input.round) || input.round < 1) issues.push('Round must be a positive integer.');
  if (!Number.isSafeInteger(input.eventIndex) || input.eventIndex < 0) issues.push('Select a decoded feed event first.');
  if (!input.phase.trim()) issues.push('A phase label is required.');

  // ClockSync orders a countdown by `-source`, so a down clock must be listed
  // from the larger source reading to the smaller one in canonical order.
  const anchors = [...input.anchors].sort((a, b) => input.direction === 'down'
    ? b.source - a.source : a.source - b.source);
  if (anchors.length < 2) issues.push('At least two clock anchors are required.');
  anchors.forEach((anchor, index) => {
    if (!finite(anchor.source) || anchor.source < 0) issues.push(`Anchor ${index + 1} needs a non-negative source value.`);
    if (!finite(anchor.canonical) || anchor.canonical < 0) issues.push(`Anchor ${index + 1} needs non-negative canonical seconds.`);
    if (!anchor.provenance.trim()) issues.push(`Anchor ${index + 1} needs provenance.`);
    if (!finite(anchor.uncertainty) || anchor.uncertainty < 0) issues.push(`Anchor ${index + 1} uncertainty must be non-negative.`);
  });
  for (let i = 1; i < anchors.length; i += 1) {
    if (anchors[i].source === anchors[i - 1].source || anchors[i].canonical <= anchors[i - 1].canonical) {
      issues.push('Clock anchors must be strictly ordered in source and increasing in canonical time.');
      break;
    }
  }

  const annotation = input.annotation;
  if (!annotation) {
    issues.push('A manual spatial sample is required; no coordinate is inferred from the replay.');
  } else {
    if (!annotation.actor.trim()) issues.push('The annotated actor is required.');
    if (![annotation.x, annotation.y].every(finite)) issues.push('Annotated x and y must be numbers.');
    if (!finite(annotation.floor) || !Number.isInteger(annotation.floor)) {
      issues.push('Annotated floor must be an integer.');
    }
    if (!finite(annotation.windowStart) || !finite(annotation.windowEnd)
      || annotation.windowStart < 0 || annotation.windowEnd < 0
      || annotation.windowStart >= annotation.windowEnd) {
      issues.push('The spatial window needs start < end in canonical seconds; both must be non-negative.');
    }
    if (!finite(annotation.uncertainty) || annotation.uncertainty < 0) {
      issues.push('Spatial window uncertainty is required and must be non-negative.');
    }
    if (annotation.t !== null && !finite(annotation.t)) issues.push('The sample time must be a number or left blank.');
    if (annotation.t !== null && finite(annotation.t)
      && (annotation.t < annotation.windowStart || annotation.t > annotation.windowEnd)) {
      issues.push('The sample time must fall inside the spatial window.');
    }
  }

  if (input.video) {
    const v = input.video;
    if (!finite(v.clipStart) || !finite(v.clipEnd)
      || v.clipStart < 0 || v.clipEnd < 0 || !(v.clipStart < v.clipEnd)) {
      issues.push('A POV clip needs non-negative, increasing clip times.');
    }
    if (!finite(v.canonicalStart) || !finite(v.canonicalEnd)
      || v.canonicalStart < 0 || v.canonicalEnd < 0 || !(v.canonicalStart < v.canonicalEnd)) {
      issues.push('A POV clip needs non-negative, increasing canonical anchor times.');
    }
    if (!v.label.trim()) issues.push('The POV clip label is required.');
  }

  if (issues.length) return { ok: false, issues };

  const phaseSegment = {
    name: 'phase-clock',
    kind: 'phase_clock',
    phase: input.phase,
    direction: input.direction,
    source: 'author-provided observations',
    anchors: anchors.map((anchor) => ({
      source: anchor.source,
      canonical: anchor.canonical,
      provenance: anchor.provenance.trim(),
      uncertainty: anchor.uncertainty,
    })),
  };
  const segments: Record<string, unknown>[] = [phaseSegment];
  if (input.video) {
    segments.push({
      name: 'pov-clip',
      kind: 'clip',
      source: 'browser-local observer clip',
      anchors: [
        { source: input.video.clipStart, canonical: input.video.canonicalStart, provenance: input.video.label.trim(), uncertainty: 0 },
        { source: input.video.clipEnd, canonical: input.video.canonicalEnd, provenance: input.video.label.trim(), uncertainty: 0 },
      ],
    });
  }

  const a = annotation!;
  const manifest: Record<string, unknown> = {
    format: 'siege-encounter/1',
    ...(input.description?.trim() ? { description: input.description.trim() } : {}),
    match: { id: input.matchId, map: input.map.trim(), build: input.build.trim() },
    round: input.round,
    event: { sourceIndex: input.eventIndex, phase: input.phase },
    clock: { segments },
    spatial: {
      calibration: {
        units: 'm', coordinateSystem: 'map_xy',
        mapName: input.map.trim(), build: input.build.trim(),
      },
      window: { start: a.windowStart, end: a.windowEnd, uncertainty: a.uncertainty },
      subject: {
        actor: a.actor.trim(),
        samples: [{
          t: a.t ?? a.windowStart, x: a.x, y: a.y, floor: a.floor,
          source: 'manual', valid: true,
        }],
      },
      teammates: [],
    },
    ...(input.video ? { video: { segment: 'pov-clip', label: input.video.label.trim(), mimeType: input.video.mimeType.trim() || 'video/mp4' } } : {}),
  };
  return { ok: true, manifest };
}

/** A compact, path-free record of the selected event facts and author choices. */
export function compactEventEvidence(input: AuthoringInput) {
  return {
    format: 'siege-event-evidence/1',
    generatedAt: new Date().toISOString(),
    match: { id: input.matchId, map: input.map, build: input.build },
    round: input.round,
    event: { sourceIndex: input.eventIndex, ...(input.eventFacts ?? {}) },
    timeSource: {
      phase: input.phase,
      direction: input.direction,
      anchors: input.anchors,
      provenance: 'author-provided; not a native replay clock',
    },
    annotation: input.annotation
      ? { ...input.annotation, source: 'manual', provenance: 'author-provided; separate from native replay data' }
      : { unavailable: 'No manual spatial sample was entered.' },
    video: input.video
      ? { ...input.video, media: 'browser-local; never part of this export' }
      : { unavailable: 'No POV clip was declared.' },
    caveat: 'Event facts come from the decoded feed. Anchors and coordinates are author annotations, not native replay positions or visibility.',
  };
}
