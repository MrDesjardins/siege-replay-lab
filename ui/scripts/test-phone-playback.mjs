import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('Team Recap phone DOM order puts context, stage, transport and one question before disclosures', () => {
  const tsx = read('../src/roundRecap/TeamRecap.tsx');
  const compactStart = tsx.indexOf('if (compact) return');
  assert.ok(compactStart > 0, 'compact Team Recap branch exists');
  const desktopStart = tsx.indexOf('return <section className="team-recap" aria-label', compactStart);
  assert.ok(desktopStart > compactStart, 'desktop branch follows compact branch');
  const compact = tsx.slice(compactStart, desktopStart);
  const order = ['{compactContext}', '{stageElement}', '{transportElement}', '{questionElement}', '{compactDisclosures}'];
  let cursor = -1;
  for (const token of order) {
    const at = compact.indexOf(token);
    assert.ok(at > cursor, `${token} follows the previous compact block`);
    cursor = at;
  }
  const disclosures = tsx.slice(tsx.indexOf('const compactDisclosures'), tsx.indexOf('if (focusMode)'));
  for (const label of ['Stage &amp; camera', 'More review cues', 'Export team coaching reel', 'Keyboard shortcuts', 'Teams and legend']) {
    assert.ok(disclosures.includes(label), `compact disclosure: ${label}`);
  }
  assert.match(tsx, /const compact = useCompactLayout\(\);/);
  assert.match(tsx, /max-width: 760px\), \(max-height: 520px/);
});

test('Team Recap compact CSS keeps stage height, 44 px controls and focus mode', () => {
  const css = read('../src/roundRecap/TeamRecap.css');
  assert.match(css, /\.team-recap--compact \.recap-stage\s*\{[^}]*height: clamp\(220px, 34dvh, 320px\)/);
  assert.match(css, /\.team-recap--compact \.recap-scrubber input\s*\{ height: 44px; \}/);
  assert.match(css, /\.team-recap--compact \.recap-play\s*\{[^}]*min-height: 44px/);
  assert.match(css, /\.recap-focus-toggle\s*\{[^}]*min-height: 44px; min-width: 44px/);
  assert.match(css, /\.team-recap--focus\s*\{[^}]*position: fixed/);
  assert.match(css, /\.recap-feed__list\s*\{ touch-action: pan-y; \}/);
});

test('Aim phone DOM order puts compact context, stage, transport and review before disclosures', () => {
  const tsx = read('../src/aim/EngagementView.tsx');
  const compactStart = tsx.indexOf('{compact ? <>');
  assert.ok(compactStart > 0, 'compact Aim dock branch exists');
  const desktopStart = tsx.indexOf('</> : <>', compactStart);
  assert.ok(desktopStart > compactStart);
  const compact = tsx.slice(compactStart, desktopStart);
  const order = ['{compactDockContext}', '{stageBlock}', '{transportElement}', '{compactDisclosures}'];
  let cursor = -1;
  for (const token of order) {
    const at = compact.indexOf(token);
    assert.ok(at > cursor, `${token} follows the previous compact block`);
    cursor = at;
  }
  assert.ok(!compact.includes('{inlineStageControls && stageControls}'), 'camera controls do not precede the compact stage');
  const disclosures = tsx.slice(tsx.indexOf('const compactDisclosures'), tsx.indexOf('const transportElement'));
  for (const label of ['Stage &amp; cameras', 'Legend &amp; event overlay', 'Playback speed', 'Playback shortcuts']) {
    assert.ok(disclosures.includes(label), `compact Aim disclosure: ${label}`);
  }
  assert.match(tsx, /const compact = useCompactLayout\(\);/);
  assert.match(tsx, /max-width: 699px\), \(max-height: 699px/);
});

test('Aim compact CSS gives the stage real height and 44 px primary controls', () => {
  const css = read('../src/aim/aim.css');
  assert.match(css, /\.aim-theater--compact \.aim-stage[\s\S]*?height: clamp\(220px, 34dvh, 320px\)/);
  assert.match(css, /\.aim-theater--compact \.aim-tbtn\s*\{ width: 44px; height: 44px; \}/);
  assert.match(css, /\.aim-theater--compact \.aim-transport \.aim-scrub\s*\{[^}]*height: 44px/);
  assert.match(css, /\.aim-compact-focus\s*\{[^}]*min-height: 44px; min-width: 44px/);
  assert.match(css, /\.aim-disclosure > summary\s*\{[\s\S]*?min-height: 44px/);
  assert.match(css, /\.aim-theater--compact \.aim-disclosure \.aim-stage__legend/);
});

test('Review rail is an in-flow collapsed bar and an Esc-dismissible drawer on narrow screens', () => {
  const tsx = read('../src/components/ReviewRail.tsx');
  const css = read('../src/components/ReviewRail.css');
  assert.match(tsx, /event\.key !== 'Escape'/);
  assert.match(tsx, /modalKeyOwned\(event, root\)/);
  assert.match(tsx, /requestAnimationFrame\(\(\) => toggleRef\.current\?\.focus\(\)\)/);
  assert.match(tsx, /review-rail__scrim/);
  assert.match(css, /\.review-rail\.is-collapsed\s*\{[^}]*position: static/);
  assert.match(css, /\.review-rail\.is-collapsed \.review-rail__toggle\s*\{[^}]*height: 44px/);
  assert.match(css, /width: min\(360px, calc\(100vw - 44px\)\)/);
});

test('Team Recap blocks Focus while recording and yields trap keys to another modal', () => {
  const tsx = read('../src/roundRecap/TeamRecap.tsx');
  assert.match(tsx, /disabled=\{exporting\} title=\{exporting \?/);
  assert.match(tsx, /if \(exporting\) return;/);
  assert.match(tsx, /modalKeyOwned\(event, root\)/);
});
