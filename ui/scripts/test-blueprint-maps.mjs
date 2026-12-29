import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  BLUEPRINT_MAPS,
  blueprintMap,
  blueprintSource,
  resolveBlueprintMap,
} from '../src/lib/blueprintMaps.ts';

test('decoded labels and opaque map ids resolve to bundled blueprint entries', () => {
  assert.equal(resolveBlueprintMap('CoastlineY10')?.map.slug, 'coastline');
  assert.equal(resolveBlueprintMap('Map(436375283234)')?.map.slug, 'coastline');
  assert.equal(resolveBlueprintMap('ClubHouse')?.map.slug, 'clubhouse');
  assert.equal(resolveBlueprintMap('Map(419965653950)')?.map.slug, 'calypso');
  assert.equal(resolveBlueprintMap('not-a-map'), null);
  assert.equal(resolveBlueprintMap(null, '2F Cigar Room')?.map.slug, 'calypso');
  assert.equal(resolveBlueprintMap(null, 'Hookah Lounge')?.map.slug, 'coastline');
});

test('sheet order keeps split floors and non-bottom-up numbering explicit', () => {
  const bank = blueprintMap('bank');
  assert.deepEqual(bank.sheets.map((sheet) => [sheet.sheet, sheet.floor]), [[3, 'B'], [1, '1F'], [2, '2F'], [4, 'Roof']]);
  const stadium = blueprintMap('stadiumalpha');
  assert.deepEqual(stadium.sheets.map((sheet) => sheet.floor), ['B', '1F', '2F', 'Roof']);
  const tower = blueprintMap('tower');
  assert.equal(tower.sheets[0].sheet, 2, 'blank archive sheet 1 is not offered');
});

test('bundled sheet floor names match the published geometry', () => {
  for (const map of BLUEPRINT_MAPS) {
    const doc = JSON.parse(readFileSync(new URL(`../../research/map3d/${map.slug}.json`, import.meta.url), 'utf8'));
    assert.deepEqual(map.sheets.map((sheet) => [sheet.sheet, sheet.floor]),
      doc.floors.map((floor) => [floor.sheet, floor.name]), map.slug);
  }
});

test('catalogue is complete, indexed and source-linked without inventing maps', () => {
  assert.ok(BLUEPRINT_MAPS.length >= 27);
  for (const map of BLUEPRINT_MAPS) {
    assert.equal(blueprintMap(map.slug)?.title, map.title);
    assert.ok(map.sheets.length > 0);
    assert.match(blueprintSource(map.slug), /ubisoft\.com/);
    assert.ok(map.native.some((label) => resolveBlueprintMap(label)?.map.slug === map.slug));
  }
  const props = BLUEPRINT_MAPS.filter((map) => map.props).map((map) => map.slug);
  assert.equal(props.length, BLUEPRINT_MAPS.length);
});

test('source links use the official page slug from fetch_blueprints.py', () => {
  assert.match(blueprintSource('calypso'), /\/maps\/calypso-casino$/);
  assert.match(blueprintSource('hereford'), /\/maps\/hereford-base$/);
  assert.match(blueprintSource('plane'), /\/maps\/presidential-plane$/);
  assert.match(blueprintSource('stadiumalpha'), /\/maps\/stadium-alpha$/);
  assert.match(blueprintSource('coastline'), /\/maps\/coastline$/);
  const links = BLUEPRINT_MAPS.map((map) => blueprintSource(map.slug));
  assert.equal(new Set(links).size, links.length, 'each bundled map links to its own page');
});
