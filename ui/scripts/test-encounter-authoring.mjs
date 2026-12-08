import assert from 'node:assert/strict';
import test from 'node:test';
import { buildEncounterManifest, compactEventEvidence } from '../src/lib/encounterAuthoring.ts';

const base = {
  matchId: 'm1', map: 'Coastline', build: 'build-1', round: 2, eventIndex: 7,
  phase: 'action', direction: 'down', description: '',
  anchors: [
    { source: 120, canonical: 45, provenance: 'annotator A 2:00', uncertainty: 0.1 },
    { source: 60, canonical: 105, provenance: 'annotator A 1:00', uncertainty: 0.1 },
  ],
  annotation: {
    actor: 'Alice', x: 1, y: 2, floor: 1, windowStart: 44, windowEnd: 49, t: null, uncertainty: 0.15,
  },
  video: null,
  eventFacts: { kind: 'Kill', clock: '1:30', seconds: 90, actor: 'Alice', target: 'Bob' },
};

test('a complete author draft becomes a validation-shaped, path-free manifest', () => {
  const result = buildEncounterManifest(base);
  assert.equal(result.ok, true);
  const manifest = result.manifest;
  assert.deepEqual(manifest.match, { id: 'm1', map: 'Coastline', build: 'build-1' });
  assert.deepEqual(manifest.event, { sourceIndex: 7, phase: 'action' });
  assert.deepEqual(manifest.clock.segments[0].anchors.map((anchor) => anchor.source), [120, 60]);
  assert.equal(manifest.spatial.subject.samples[0].source, 'manual');
  assert.equal(manifest.video, undefined);
  const text = JSON.stringify(manifest);
  assert.ok(!text.includes('"path"') && !text.includes('"url"'));
});

test('clock order, required anchors and manual spatial evidence stay explicit', () => {
  const missing = buildEncounterManifest({ ...base, anchors: base.anchors.slice(0, 1), annotation: null });
  assert.equal(missing.ok, false);
  assert.ok(missing.issues.some((issue) => /two clock anchors/.test(issue)));
  assert.ok(missing.issues.some((issue) => /manual spatial sample/.test(issue)));

  const unordered = buildEncounterManifest({
    ...base,
    anchors: [
      { source: 100, canonical: 40, provenance: 'a', uncertainty: 0 },
      { source: 100, canonical: 80, provenance: 'b', uncertainty: 0 },
    ],
  });
  assert.equal(unordered.ok, false);
  assert.ok(unordered.issues.some((issue) => /strictly ordered/.test(issue)));

  const badWindow = buildEncounterManifest({ ...base, annotation: { ...base.annotation, windowStart: 50, windowEnd: 50 } });
  assert.equal(badWindow.ok, false);
  assert.ok(badWindow.issues.some((issue) => /window needs start < end/.test(issue)));
});

test('an optional POV clip adds a separate clip segment without naming a file', () => {
  const result = buildEncounterManifest({
    ...base,
    video: {
      label: 'Observer clip', mimeType: 'video/mp4',
      clipStart: 4, clipEnd: 9, canonicalStart: 44, canonicalEnd: 49,
    },
  });
  assert.equal(result.ok, true);
  const segments = result.manifest.clock.segments;
  assert.equal(segments[1].kind, 'clip');
  assert.equal(segments[1].phase, undefined);
  assert.deepEqual(result.manifest.video, { segment: 'pov-clip', label: 'Observer clip', mimeType: 'video/mp4' });
  assert.ok(!JSON.stringify(result.manifest).includes('C:'));
});

test('the local contract rejects negative clips, fractional floors and implicit uncertainty', () => {
  const negative = buildEncounterManifest({
    ...base,
    video: { label: 'clip', mimeType: 'video/mp4', clipStart: -1, clipEnd: 4, canonicalStart: 44, canonicalEnd: 48 },
  });
  assert.equal(negative.ok, false);
  assert.ok(negative.issues.some((issue) => /non-negative, increasing clip times/.test(issue)));

  const fractional = buildEncounterManifest({
    ...base,
    annotation: { ...base.annotation, floor: 1.5 },
  });
  assert.equal(fractional.ok, false);
  assert.ok(fractional.issues.some((issue) => /floor must be an integer/.test(issue)));

  const noUncertainty = buildEncounterManifest({
    ...base,
    annotation: { ...base.annotation, uncertainty: Number.NaN },
  });
  assert.equal(noUncertainty.ok, false);
  assert.ok(noUncertainty.issues.some((issue) => /uncertainty is required/.test(issue)));

  const noAnchorUncertainty = buildEncounterManifest({
    ...base,
    anchors: base.anchors.map((anchor) => ({ ...anchor, uncertainty: Number.NaN })),
  });
  assert.equal(noAnchorUncertainty.ok, false);
  assert.ok(noAnchorUncertainty.issues.some((issue) => /uncertainty must be non-negative/.test(issue)));
});

test('compact evidence keeps event facts and separates author annotations from replay data', () => {
  const evidence = compactEventEvidence(base);
  assert.equal(evidence.format, 'siege-event-evidence/1');
  assert.equal(evidence.event.kind, 'Kill');
  assert.equal(evidence.timeSource.provenance, 'author-provided; not a native replay clock');
  assert.match(evidence.annotation.provenance, /separate from native replay data/);
  assert.match(evidence.caveat, /not native replay positions/);
});
