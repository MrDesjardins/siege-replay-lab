import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { COMMON_BUILDERS, SPECS, variantOf, zRange } from '../src/aim/theater/quality/props/common/index.ts';
import { clearShared, Prop } from '../src/aim/theater/quality/props/kit.ts';

// The union is erased at run time, so read it from the frozen contract's text.
const pack = readFileSync(new URL('../src/aim/theater/quality/pack.ts', import.meta.url), 'utf8');
const KINDS = [...pack.match(/export type CommonKind =([^;]+);/)[1].matchAll(/'(\w+)'/g)].map(m => m[1]);
const TOLERANCE = .006;

function build(kind, [L, W, H], variant, keepShared = false) {
  const prop = new Prop();
  COMMON_BUILDERS[kind](prop, { L, W, H, variant });
  if (!keepShared) clearShared();
  return prop;
}

/** Every drawn mesh: merged parts, then instances with their matrices. */
const meshes = prop => [...prop.parts.map(p => ({ ...p, matrix: null })), ...prop.instances];
const triangles = prop => meshes(prop).reduce((sum, { geometry }) =>
  sum + (geometry.getIndex()?.count ?? geometry.getAttribute('position').count) / 3, 0);

function vertices(prop) {
  const out = [], v = new THREE.Vector3();
  for (const { geometry, matrix, finish, color } of meshes(prop)) {
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i);
      if (matrix) v.applyMatrix4(matrix);
      out.push({ x: v.x, y: v.y, z: v.z, finish, color });
    }
  }
  return out;
}

function box(points) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of points) [p.x, p.y, p.z].forEach((value, i) => {
    min[i] = Math.min(min[i], value);
    max[i] = Math.max(max[i], value);
  });
  return { min, max };
}

/** Range corners, plus mixed extremes that break proportions. */
function sizes(kind) {
  const { min, typical, large } = SPECS[kind];
  return {
    min, typical, large,
    deepNarrow: [large[0], min[1], typical[2]],
    shallowWide: [min[0], large[1], typical[2]],
    low: [typical[0], typical[1], min[2]],
    tall: [typical[0], typical[1], large[2]],
    squatWide: [large[0], large[1], min[2]],
    thinTall: [min[0], min[1], large[2]],
  };
}

const each = run => {
  for (const kind of KINDS) SPECS[kind].variants.forEach((name, variant) => run(kind, variant, name));
};

test('archive shelving has carton lids, handholds and steel shelf lips within budget', () => {
  const prop = build('openShelving', SPECS.openShelving.typical, 2);
  const colors = new Set(meshes(prop).map(part => part.color.toLowerCase()));
  for (const color of ['#a48d68', '#51483b', '#56616b']) assert.ok(colors.has(color), color);
  assert.ok(triangles(prop) < 30000, `archive rack has ${triangles(prop)} triangles`);
});

test('every CommonKind has a builder, a spec and 2 to 4 named variants', () => {
  assert.ok(KINDS.length >= 60, `parsed ${KINDS.length} kinds`);
  assert.deepEqual(Object.keys(COMMON_BUILDERS).sort(), [...KINDS].sort());
  assert.deepEqual(Object.keys(SPECS).sort(), [...KINDS].sort());
  for (const kind of KINDS) {
    const { variants, min, typical, large } = SPECS[kind];
    assert.ok(variants.length >= 2 && variants.length <= 4, `${kind} has ${variants.length} variants`);
    typical.forEach((value, i) => assert.ok(min[i] <= value && value <= large[i], `${kind} size order`));
    assert.equal(variantOf(kind, variants.length), 0);
    assert.equal(variantOf(kind, -1), variants.length - 1);
  }
});

test('all variants stay inside L x W x H at every size', () => {
  const failures = [];
  each((kind, variant) => {
    for (const [name, size] of Object.entries(sizes(kind))) {
      const [L, W, H] = size;
      const { min, max } = box(vertices(build(kind, size, variant)));
      const [low, high] = zRange(kind, variant, W, H);
      const over = Math.max(-L / 2 - min[0], max[0] - L / 2, -W / 2 - min[1], max[1] - W / 2, low - min[2], max[2] - high);
      if (over > TOLERANCE) {
        failures.push(`${kind} ${variant} ${name} ${size}: over ${over.toFixed(3)} x ${min[0].toFixed(2)}..${max[0].toFixed(2)} `
          + `y ${min[1].toFixed(2)}..${max[1].toFixed(2)} z ${min[2].toFixed(2)}..${max[2].toFixed(2)} of ${low.toFixed(2)}..${high.toFixed(2)}`);
      }
    }
  });
  assert.deepEqual(failures, []);
});

test('models use their footprint and height', () => {
  // Round, hung and hanging items follow the smaller side or a fixed mount size.
  const loose = new Set(['floorLamp', 'tableLamp', 'ceilingLamp', 'wallLamp', 'painting', 'plant', 'roundTable', 'stool', 'column', 'barrel',
    'trashBin', 'urinal', 'tv', 'pipeRun', 'radiator']);
  const failures = [];
  each((kind, variant) => {
    if (loose.has(kind)) return;
    const [L, W, H] = SPECS[kind].typical;
    const { min, max } = box(vertices(build(kind, [L, W, H], variant)));
    const used = [(max[0] - min[0]) / L, (max[1] - min[1]) / W, max[2] / zRange(kind, variant, W, H)[1]];
    if (used.some(value => value < .6)) failures.push(`${kind} ${variant}: ${used.map(value => value.toFixed(2))}`);
  });
  assert.deepEqual(failures, []);
});

test('geometry is finite, has unit normals and is never mirrored', () => {
  const failures = [], v = new THREE.Vector3();
  each((kind, variant) => {
    for (const size of [SPECS[kind].min, SPECS[kind].typical, SPECS[kind].large]) {
      const prop = build(kind, size, variant);
      assert.ok(prop.parts.length + prop.instances.length > 0, `${kind} is empty`);
      for (const { geometry, matrix, color } of meshes(prop)) {
        assert.match(color, /^#[0-9a-f]{6}$/i, `${kind} ${variant} colour ${color}`);
        const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
        if (!normal) { failures.push(`${kind} ${variant}: no normals`); return; }
        for (let i = 0; i < position.count; i++) {
          if (!Number.isFinite(position.getX(i) + position.getY(i) + position.getZ(i))) { failures.push(`${kind} ${variant}: position`); return; }
          const length = v.fromBufferAttribute(normal, i).length();
          // A zero normal is allowed only on a collapsed triangle of a closed pole.
          if (!(Math.abs(length - 1) < .03 || length === 0)) { failures.push(`${kind} ${variant}: normal ${length}`); return; }
        }
        if (matrix && !(matrix.determinant() > 0)) { failures.push(`${kind} ${variant}: instance determinant ${matrix.determinant()}`); return; }
      }
    }
  });
  assert.deepEqual(failures, []);
});

test('triangle budgets, instances included', () => {
  const failures = [];
  each((kind, variant) => {
    for (const [name, size] of Object.entries(sizes(kind))) {
      const count = triangles(build(kind, size, variant));
      // Large footprints repeat bays, seats and stacks: allow up to the hero ceiling.
      const limit = name === 'typical' || name === 'min' || name === 'low' ? SPECS[kind].budget : Math.max(SPECS[kind].budget * 2, 12000);
      if (count > limit || count < 40) failures.push(`${kind} ${variant} ${name}: ${count} / ${limit}`);
    }
  });
  assert.deepEqual(failures, []);
});

function hash(prop) {
  const h = createHash('sha256');
  for (const { geometry, matrix, finish, color } of meshes(prop)) {
    h.update(finish + color);
    h.update(Buffer.from(new Float32Array(geometry.getAttribute('position').array).buffer));
    if (matrix) h.update(Buffer.from(new Float32Array(matrix.elements).buffer));
  }
  return h.digest('hex');
}

test('builds are deterministic, whatever was built before with the instance cache kept', () => {
  const first = new Map();
  each((kind, variant) => first.set(`${kind} ${variant}`, hash(build(kind, SPECS[kind].typical, variant))));
  // Reverse order, other sizes in between, and one shared cache for the lot.
  clearShared();
  for (const kind of [...KINDS].reverse()) for (let variant = SPECS[kind].variants.length - 1; variant >= 0; variant--) {
    build(kind, SPECS[kind].large, variant, true);
    assert.equal(hash(build(kind, SPECS[kind].typical, variant, true)), first.get(`${kind} ${variant}`), `${kind} ${variant}`);
  }
  clearShared();
});

const mean = (list, axis = 'x') => {
  assert.ok(list.length > 0, 'empty selection');
  return list.reduce((sum, p) => sum + p[axis], 0) / list.length;
};
const above = share => (p, [, , H]) => p.z > H * share;
const tone = (...colors) => p => colors.includes(p.color.toLowerCase());
const finish = name => p => p.finish === name;

/**
 * Each probe selects vertices without looking at x, then says which side they must be on:
 * a model turned 180 degrees flips the sign and fails.
 */
const FRONT = 1, BACK = -1;
const PROBES = [
  ['chair', [0, 1, 2, 3], BACK, above(.8)],
  ['officeChair', [0, 1, 2], BACK, above(.8)],
  ['sofa', [0, 1, 2, 3], BACK, above(.82)],
  ['armchair', [0, 1, 2], BACK, above(.8)],
  ['bench', [0, 1, 2], BACK, above(.75), [.55, 1.6, 1]],
  ['bed', [0, 1, 2], BACK, above(.75)],
  ['toilet', [0, 1], BACK, above(.8), [.7, .42, .9]],
  ['desk', [0], BACK, finish('glow')],
  ['monitorDesk', [0, 1, 2], BACK, p => p.finish === 'glow' && p.z > .8],
  ['bookshelf', [0, 1, 2, 3], FRONT, p => p.color === '#8c3b30' || p.color === '#34557a' || p.color === '#2f4f73' || p.color === '#e2d3a4'],
  ['wardrobe', [0], FRONT, tone('#b08f4f')],
  ['wardrobe', [2], FRONT, tone('#b08f4f')],
  ['locker', [0, 1, 2], FRONT, tone('#d3d8db')],
  ['filingCabinet', [0, 1, 2], FRONT, tone('#b9bfc3', '#d3d8db')],
  ['dresser', [0, 2], FRONT, tone('#b08f4f'), [.5, 1.2, .85]],
  ['nightstand', [0], FRONT, tone('#b08f4f'), [.45, .5, .55]],
  ['cabinet', [2], FRONT, tone('#b08f4f')],
  ['toolChest', [1, 2], FRONT, p => p.color === '#b9bfc3' && p.z < .7],
  ['fridge', [0, 1], FRONT, tone('#d3d8db')],
  ['stove', [0, 1, 2], FRONT, finish('glass')],
  ['kitchenCounter', [0], FRONT, tone('#b9bfc3'), [.65, 2.4, .92]],
  ['kitchenSink', [0, 2], BACK, p => p.color === '#d3d8db' && p.z > .95],
  ['washbasin', [1], BACK, p => p.color === '#d3d8db' && p.z > .86],
  ['bathtub', [0], BACK, tone('#d3d8db')],
  ['shower', [0, 1, 2], BACK, (p, [, , H]) => p.color === '#d3d8db' && p.z > H - .05],
  ['urinal', [0], BACK, tone('#d3d8db')],
  ['counter', [0], FRONT, tone('#8c6a48')],
  ['barCounter', [0, 1], FRONT, p => p.color === '#b08f4f' && p.z < .3],
  ['serverRack', [0], FRONT, tone('#101215')],
  ['serverRack', [1], FRONT, finish('glow')],
  ['arcade', [0, 1], FRONT, p => p.color === '#d03a30' || p.color === '#e8c02c'],
  ['arcade', [2], BACK, above(.75)],
  ['piano', [0, 1], FRONT, tone('#5d1f26')],
  ['piano', [2], FRONT, tone('#f1eee2'), [2, 1.5, 1.2]],
  ['fireplace', [0, 1, 2], BACK, tone('#151210')],
  ['radiator', [1], BACK, tone('#6b7177')],
  ['workbench', [1], BACK, finish('glow'), [.75, 2, 1.9]],
  ['generator', [0], FRONT, tone('#e6e2d5')],
  ['generator', [1], FRONT, finish('glow')],
  ['generator', [2], FRONT, finish('glow')],
  ['car', [0, 1], BACK, tone('#a5241f')],
  ['car', [2, 3], FRONT, tone('#f4f1dc')],
  ['van', [0, 1, 2], FRONT, tone('#f4f1dc')],
  ['motorcycle', [0, 1, 2], FRONT, tone('#f7f1d2')],
];

test('asymmetric items face +X', () => {
  const failures = [];
  for (const [kind, variants, side, select, size] of PROBES) for (const variant of variants) {
    const at = size ?? SPECS[kind].typical;
    const chosen = vertices(build(kind, at, variant)).filter(p => select(p, at));
    const x = chosen.length ? mean(chosen) : NaN;
    if (!(x * side > at[0] * .04)) failures.push(`${kind} ${variant}: mean x ${x.toFixed(3)} of L ${at[0]}`);
  }
  assert.deepEqual(failures, []);
});

test('wall items sit against their back', () => {
  for (const [kind, variants] of [['painting', [0, 1, 2, 3]], ['wallLamp', [0, 1, 2, 3]], ['tv', [1]], ['cabinet', [3]], ['pipeRun', [0, 1, 2]]]) {
    for (const variant of variants) {
      // A deep footprint, so the front cannot also reach the edge.
      const { large, typical } = SPECS[kind];
      const size = [large[0], typical[1], typical[2]];
      const { min, max } = box(vertices(build(kind, size, variant)));
      assert.ok(min[0] < -size[0] / 2 + .012, `${kind} ${variant} floats ${(min[0] + size[0] / 2).toFixed(3)} off the wall`);
      if (kind !== 'painting' && kind !== 'pipeRun' && kind !== 'cabinet') assert.ok(max[0] < size[0] / 2 + TOLERANCE);
    }
  }
});

test('railings and pipes run along the longer side', () => {
  for (const kind of ['railing', 'pipeRun']) SPECS[kind].variants.forEach((_, variant) => {
    for (const [size, axis] of [[[.2, 3, 1.05], 1], [[3, .2, 1.05], 0]]) {
      const { min, max } = box(vertices(build(kind, size, variant)));
      assert.ok(max[axis] - min[axis] > 2.7, `${kind} ${variant} axis ${axis}`);
    }
  });
});

test('floor items with headroom carry things; without it the top is clean', () => {
  for (const [kind, surface] of [['table', .76], ['desk', .76], ['kitchenCounter', .92], ['counter', 1.05], ['barCounter', 1.1]]) {
    const { typical } = SPECS[kind];
    const bare = triangles(build(kind, [typical[0], typical[1], surface], 0));
    const dressed = vertices(build(kind, [typical[0], typical[1], surface + .45], 0));
    assert.ok(box(dressed).max[2] > surface + .05, `${kind} stays bare with headroom`);
    assert.ok(dressed.length / 3 > 0 && triangles(build(kind, [typical[0], typical[1], surface + .45], 0)) > bare, `${kind} adds nothing`);
  }
});

test('sizes outside the range still build without error or NaN', () => {
  each((kind, variant) => {
    for (const k of [.6, 1.4]) {
      const size = SPECS[kind].typical.map(value => value * k);
      for (const p of vertices(build(kind, size, variant))) assert.ok(Number.isFinite(p.x + p.y + p.z), `${kind} ${variant} x${k}`);
    }
  });
});
