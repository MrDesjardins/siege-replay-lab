/** Generic furniture for every Detailed map: one builder per CommonKind. */
import type { CommonKind } from '../../pack.ts';
import type { Builder } from '../kit.ts';
import { toilet, washbasin, bathtub, shower, urinal } from './bathroom.ts';
import { ceilingLamp, column, fireplace, floorLamp, painting, plant, radiator, railing, tableLamp, trashBin, wallLamp } from './decor.ts';
import { arcade, piano, serverRack, tv } from './electronics.ts';
import { barrel, boxStack, crate, crateStack, generator, pallet, pipeRun } from './industrial.ts';
import { fridge, kitchenCounter, kitchenSink, stove } from './kitchen.ts';
import { armchair, bed, bench, chair, officeChair, sofa, stool } from './seating.ts';
import { bookshelf, cabinet, displayCase, dresser, filingCabinet, locker, nightstand, openShelving, toolChest, wardrobe } from './storage.ts';
import { barCounter, coffeeTable, counter, desk, monitorDesk, poolTable, roundTable, table, workbench } from './tables.ts';
import { car, motorcycle, van } from './vehicles.ts';

export { SPECS, paintingHeight, screenHeight, variantOf, zRange, type KindSpec } from './spec.ts';

export const COMMON_BUILDERS: Record<CommonKind, Builder> = {
  table, roundTable, coffeeTable, desk, chair, officeChair, stool, sofa, armchair, bench,
  bed, nightstand, wardrobe, dresser, bookshelf, openShelving, filingCabinet, locker, cabinet,
  counter, kitchenCounter, kitchenSink, stove, fridge, barCounter, displayCase,
  toilet, washbasin, bathtub, shower, urinal,
  tv, monitorDesk, serverRack, arcade, piano, poolTable, fireplace, radiator,
  crate, crateStack, boxStack, barrel, pallet, toolChest, workbench, trashBin, generator,
  plant, floorLamp, tableLamp, ceilingLamp, wallLamp, painting, pipeRun, column, railing,
  car, van, motorcycle,
};
