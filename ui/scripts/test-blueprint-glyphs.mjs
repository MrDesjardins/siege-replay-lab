import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NIGHTHAVEN_OBJECTIVE_GLYPHS,
  aimBlueprintSite,
  applyGlyphGate,
  blueprintGlyphPlan,
  glyphBackdropColor,
  glyphCoversPixel,
  matchObjectiveSite,
} from '../src/lib/blueprintGlyphs.ts';
import { blueprintGlyphImageUrl } from '../src/lib/blueprintGlyphImage.ts';

const W = 1600, H = 900;

test('eight verified Nighthaven seeds map to tight, disjoint diamond masks on the right sheets', () => {
  const expected = [
    ['B Tank', 1, [806, 511], [798, 495, 821, 527]],
    ['B Assembly', 1, [927, 556], [918, 539, 943, 572]],
    ['1F Cafeteria', 2, [1069, 352], [1061, 336, 1085, 367]],
    ['1F Kitchen', 2, [1087, 406], [1079, 390, 1103, 422]],
    ['1F Control', 2, [801, 498], [793, 482, 817, 515]],
    ['1F Storage', 2, [888, 543], [881, 528, 904, 559]],
    ['2F Command Center', 3, [843, 448], [835, 432, 858, 465]],
    ['2F Servers', 3, [909, 507], [902, 491, 925, 523]],
  ];
  assert.equal(NIGHTHAVEN_OBJECTIVE_GLYPHS.length, expected.length);
  for (const [id, sheet, seed, box] of expected) {
    const glyph = NIGHTHAVEN_OBJECTIVE_GLYPHS.find(item => item.id === id);
    assert.ok(glyph, id);
    assert.equal(glyph.sheet, sheet, id);
    assert.deepEqual(glyph.seed, seed, id);
    assert.deepEqual(glyph.box, box, id);
    // The measured diamond centre is within 1 px of seed x+4, y.
    assert.ok(Math.abs(glyph.center[0] - (seed[0] + 4)) <= 1, id + ' x');
    assert.ok(Math.abs(glyph.center[1] - seed[1]) <= 1, id + ' y');
    assert.ok(glyph.halfWidth <= 13.5 && glyph.halfHeight <= 17, id + ' tight extents');
    // Every measured edge pixel is covered, and the next pixel outside is not.
    const [left, top, right, bottom] = box;
    assert.ok(glyphCoversPixel(glyph, (left + right) / 2, top), id + ' top');
    assert.ok(glyphCoversPixel(glyph, (left + right) / 2, bottom), id + ' bottom');
    assert.ok(glyphCoversPixel(glyph, left, Math.round(glyph.center[1])), id + ' left');
    assert.ok(glyphCoversPixel(glyph, right, Math.round(glyph.center[1])), id + ' right');
    assert.equal(glyphCoversPixel(glyph, (left + right) / 2, top - 1), false, id + ' above');
    assert.equal(glyphCoversPixel(glyph, (left + right) / 2, bottom + 1), false, id + ' below');
    assert.equal(glyphCoversPixel(glyph, left - 1, Math.round(glyph.center[1])), false, id + ' left-out');
    assert.equal(glyphCoversPixel(glyph, right + 1, Math.round(glyph.center[1])), false, id + ' right-out');
  }
  for (const a of NIGHTHAVEN_OBJECTIVE_GLYPHS) {
    for (const b of NIGHTHAVEN_OBJECTIVE_GLYPHS) {
      if (a === b || a.sheet !== b.sheet) continue;
      const [al, at, ar, ab] = a.box, [bl, bt, br, bb] = b.box;
      assert.ok(ar < bl || br < al || ab < bt || bb < at, `masks overlap: ${a.id} / ${b.id}`);
      assert.equal(glyphCoversPixel(a, b.center[0], b.center[1]), false);
    }
  }
});

test('Cafeteria mask stays off the white wall and the nearby printed gold feature', () => {
  const glyph = NIGHTHAVEN_OBJECTIVE_GLYPHS.find(item => item.id === '1F Cafeteria');
  assert.ok(glyph);
  for (let y = 333; y <= 335; y++) assert.equal(glyphCoversPixel(glyph, 1073, y), false, `white wall y=${y}`);
  assert.equal(glyphCoversPixel(glyph, 1073, 336), true);
  assert.equal(glyphCoversPixel(glyph, 1054, 341), false, 'adjacent gold ink');
  assert.equal(glyphCoversPixel(glyph, 1053, 340), false, 'adjacent gold ink far corner');
});

test('site selection requires an exact floor-qualified pair and accepts documented aliases', () => {
  const ids = site => matchObjectiveSite(site)?.glyphIds.slice().sort() ?? null;
  assert.deepEqual(ids('B Assembly, B Tank'), ['B Assembly', 'B Tank']);
  assert.deepEqual(ids('B Tank, B Assembly'), ['B Assembly', 'B Tank']);
  assert.deepEqual(ids('1F Kitchen, 1F Cafeteria'), ['1F Cafeteria', '1F Kitchen']);
  assert.deepEqual(ids('1F Cafeteria, 1F Kitchen'), ['1F Cafeteria', '1F Kitchen']);
  assert.deepEqual(ids('1F Storage, 1F Control Room'), ['1F Control', '1F Storage']);
  assert.deepEqual(ids('1F Control Room, 1F Storage'), ['1F Control', '1F Storage']);
  assert.deepEqual(ids('1F Control, 1F Storage'), ['1F Control', '1F Storage']);
  assert.deepEqual(ids('2F Command Center, 2F Servers'), ['2F Command Center', '2F Servers']);
  assert.deepEqual(ids('  1f   kitchen , 1F cafeteria '), ['1F Cafeteria', '1F Kitchen']);
  assert.deepEqual(ids('地下 组装室, 地下 水箱'), ['B Assembly', 'B Tank']);
  assert.deepEqual(ids('1层 厨房, 1层 餐厅'), ['1F Cafeteria', '1F Kitchen']);
  assert.deepEqual(ids('1层 贮藏室, 1层 控制室'), ['1F Control', '1F Storage']);
  assert.deepEqual(ids('2层 机房, 2层 指挥中心'), ['2F Command Center', '2F Servers']);

  for (const unknown of [
    null, undefined, '', '1F Cafeteria', '1F Kitchen', '1F Waiting Room, 1F Cafeteria',
    'B Cafeteria, B Garage', '1F Cafeteria, 1F Storage', '1F Control Room, 1F Cafeteria',
    'B Assembly, 1F Kitchen', 'B Tank, B Tank', '1F Cafeteria, 1F Kitchen, 1F Storage',
    '2F Command Center', '1F 餐厅, 1F 厨房', '1层 厨房, 2层 机房', '1F Cafeteria Annex, 1F Kitchen',
  ]) assert.equal(matchObjectiveSite(unknown), null, String(unknown));
});

test('only Nighthaven sheets 1-3 are gated and only the active floor pair is active', () => {
  assert.equal(blueprintGlyphPlan('coastline', 2, '1F Kitchen, 1F Cafeteria'), null);
  assert.equal(blueprintGlyphPlan(null, 2, '1F Kitchen, 1F Cafeteria'), null);
  assert.equal(blueprintGlyphPlan('nighthaven', 4, '1F Kitchen, 1F Cafeteria'), null);
  assert.equal(blueprintGlyphPlan('nighthaven', null, '1F Kitchen, 1F Cafeteria'), null);

  const one = blueprintGlyphPlan('nighthaven', 2, '1F Kitchen, 1F Cafeteria');
  assert.deepEqual(one.active, ['1F Cafeteria', '1F Kitchen']);
  assert.equal(one.glyphs.length, 4);

  const wrongFloor = blueprintGlyphPlan('nighthaven', 1, '1F Kitchen, 1F Cafeteria');
  assert.equal(wrongFloor.glyphs.length, 2);
  assert.deepEqual(wrongFloor.active, []);
  assert.equal(wrongFloor.signature, 'none');

  const basement = blueprintGlyphPlan('nighthaven', 1, 'B Assembly, B Tank');
  assert.deepEqual(basement.active, ['B Tank', 'B Assembly']);
  const upper = blueprintGlyphPlan('nighthaven', 3, '2F Command Center, 2F Servers');
  assert.deepEqual(upper.active, ['2F Command Center', '2F Servers']);
  const unknown = blueprintGlyphPlan('nighthaven', 2, '1F Waiting Room, 1F Cafeteria');
  assert.deepEqual(unknown.active, []);
  assert.equal(unknown.glyphs.length, 4);
});

test('embedded Aim keeps missing replay site unknown even when the index has a known pair', () => {
  const indexed = 'B Assembly, B Tank';
  const replay = '1F Kitchen, 1F Cafeteria';
  assert.deepEqual(blueprintGlyphPlan('nighthaven', 1, aimBlueprintSite(true, null, indexed)).active, []);
  assert.deepEqual(blueprintGlyphPlan('nighthaven', 2, aimBlueprintSite(true, replay, indexed)).active, ['1F Cafeteria', '1F Kitchen']);
  assert.deepEqual(blueprintGlyphPlan('nighthaven', 1, aimBlueprintSite(false, null, indexed)).active, ['B Tank', 'B Assembly']);
});

test('a matching sheet never falls back to the raw JPEG when gating is unavailable', async () => {
  assert.equal(await blueprintGlyphImageUrl('/blueprints/nighthaven-2.jpg', 'nighthaven', 2, '1F Kitchen, 1F Cafeteria'), null);
  assert.equal(await blueprintGlyphImageUrl('/blueprints/nighthaven-3.jpg', 'nighthaven', 3, '1F Waiting Room, 1F Cafeteria'), null);
  assert.equal(await blueprintGlyphImageUrl('/blueprints/coastline-2.jpg', 'coastline', 2, '1F Kitchen, 1F Cafeteria'), '/blueprints/coastline-2.jpg');
  assert.equal(await blueprintGlyphImageUrl('/blueprints/nighthaven-4.jpg', 'nighthaven', 4, '1F Kitchen, 1F Cafeteria'), '/blueprints/nighthaven-4.jpg');
});

test('failed image loads are retried on the next visit without serving the original URL', async (t) => {
  const document = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const image = Object.getOwnPropertyDescriptor(globalThis, 'Image');
  t.after(() => {
    for (const [key, descriptor] of [['document', document], ['Image', image]]) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  let attempts = 0;
  globalThis.document = {};
  globalThis.Image = class { set src(_url) { attempts++; this.onerror(); } };
  const load = () => blueprintGlyphImageUrl('/retry/nighthaven-1.jpg', 'nighthaven', 1, 'B Assembly, B Tank');
  const first = load();
  assert.equal(load(), first, 'concurrent callers share a load');
  assert.equal(await first, null);
  assert.equal(await load(), null);
  assert.equal(attempts, 2);
});

test('gold rim pixels from the real B Tank sheet are masked while nearby wall ink survives', () => {
  const source = new Uint8ClampedArray(W * H * 4);
  const pixel = (x, y) => (y * W + x) * 4;
  const rim = [[810, 495, 94, 79, 0], [810, 527, 74, 51, 0]];
  const wall = [811, 495, 235, 240, 250];
  for (const [x, y, ...rgb] of [...rim, wall]) source.set([...rgb, 255], pixel(x, y));
  const hidden = source.slice(), active = source.slice();
  applyGlyphGate(hidden, source, W, H, 'nighthaven', 1, null);
  applyGlyphGate(active, source, W, H, 'nighthaven', 1, 'B Assembly, B Tank');
  for (const [x, y] of rim) {
    const i = pixel(x, y);
    assert.notDeepEqual(hidden.slice(i, i + 3), source.slice(i, i + 3));
  }
  assert.deepEqual(active, source);
  assert.deepEqual([...hidden.slice(pixel(...wall), pixel(...wall) + 4)], [...wall.slice(2), 255]);
});

function syntheticSheet(sheet, fill, unique) {
  const source = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < source.length; i += 4) {
    source[i] = fill[0]; source[i + 1] = fill[1]; source[i + 2] = fill[2]; source[i + 3] = 255;
  }
  for (const glyph of NIGHTHAVEN_OBJECTIVE_GLYPHS.filter(item => item.sheet === sheet)) {
    const [left, top, right, bottom] = glyph.box;
    for (let y = top - 2; y <= bottom + 2; y++) {
      for (let x = left - 2; x <= right + 2; x++) {
        if (!glyphCoversPixel(glyph, x, y)) continue;
        const index = (y * W + x) * 4;
        source[index] = unique[0]; source[index + 1] = unique[1]; source[index + 2] = unique[2]; source[index + 3] = 255;
      }
    }
  }
  // Printed features just outside the masks must survive the gate untouched.
  for (const [x, y, rgb] of [[1054, 341, [180, 150, 20]], [1073, 335, [250, 250, 250]], [1073, 333, [250, 250, 250]]]) {
    const index = (y * W + x) * 4;
    source[index] = rgb[0]; source[index + 1] = rgb[1]; source[index + 2] = rgb[2]; source[index + 3] = 255;
  }
  return source;
}

test('runtime gate masks inactive glyphs, stamps active source glyphs and leaves other print intact', () => {
  const source = syntheticSheet(2, [20, 26, 34], [240, 210, 20]);
  const glyphs = NIGHTHAVEN_OBJECTIVE_GLYPHS.filter(item => item.sheet === 2);
  const active = new Set(['1F Cafeteria', '1F Kitchen']);
  const target = new Uint8ClampedArray(W * H * 4);
  assert.equal(applyGlyphGate(target, source, W, H, 'nighthaven', 2, '1F Kitchen, 1F Cafeteria'), true);
  const fill = glyphBackdropColor(source, W, H, glyphs[0]);
  assert.deepEqual(fill, [20, 26, 34]);

  for (const glyph of glyphs) {
    const [left, top, right, bottom] = glyph.box;
    for (let y = top - 1; y <= bottom + 1; y++) {
      for (let x = left - 1; x <= right + 1; x++) {
        const index = (y * W + x) * 4;
        if (glyphCoversPixel(glyph, x, y)) {
          assert.equal(target[index + 3], 255);
          if (active.has(glyph.id)) {
            assert.equal(target[index], 240, glyph.id + ' stamped red');
            assert.equal(target[index + 1], 210, glyph.id + ' stamped green');
            assert.equal(target[index + 2], 20, glyph.id + ' stamped blue');
          } else {
            assert.deepEqual([...target.slice(index, index + 3)], fill, glyph.id + ' masked');
          }
        } else {
          assert.deepEqual([...target.slice(index, index + 4)], [0, 0, 0, 0], glyph.id + ' outside mask untouched');
        }
      }
    }
  }
  for (const [x, y] of [[1054, 341], [1073, 335], [1073, 333]]) {
    const index = (y * W + x) * 4;
    assert.deepEqual([...target.slice(index, index + 4)], [0, 0, 0, 0], 'adjacent print not overwritten');
  }

  // An unknown site masks every glyph on the sheet.
  const hidden = new Uint8ClampedArray(W * H * 4);
  assert.equal(applyGlyphGate(hidden, source, W, H, 'nighthaven', 2, '1F Waiting Room, 1F Cafeteria'), true);
  for (const glyph of glyphs) {
    const index = (Math.round(glyph.center[1]) * W + Math.round(glyph.center[0])) * 4;
    assert.deepEqual([...hidden.slice(index, index + 3)], fill, glyph.id + ' hidden');
  }

  // A correct site on another floor masks this sheet, and other maps/sheets are untouched.
  const otherFloor = new Uint8ClampedArray(W * H * 4);
  applyGlyphGate(otherFloor, source, W, H, 'nighthaven', 2, '2F Command Center, 2F Servers');
  assert.deepEqual([...otherFloor.slice((352 * W + 1073) * 4, (352 * W + 1073) * 4 + 3)], fill);
  const untouched = new Uint8ClampedArray(W * H * 4);
  assert.equal(applyGlyphGate(untouched, source, W, H, 'coastline', 2, '1F Kitchen, 1F Cafeteria'), false);
  assert.equal(applyGlyphGate(untouched, source, W, H, 'nighthaven', 4, '1F Kitchen, 1F Cafeteria'), false);
  assert.ok(untouched.every(value => value === 0));
});
