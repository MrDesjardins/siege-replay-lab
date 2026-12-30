/**
 * Coastline flights for Detailed, read from the mined cells in research/map3d/stairs/coastline.json
 * (world metres, heights above 1F). Each run's profile is the median mined height of every
 * 0.25 m slice along its climb.
 */
import type { Stairwell } from '../../pack.ts';

/** The outdoor wooden flight up to the west deck, drawn on the roof sheet. */
const westDeck: Stairwell = { id: 'west-deck', look: 'wood', runs: [
  { box: [15.375, 55.125, 17.875, 60.625], climb: 'S',
    heights: [.2, .4, .4, .8, .8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2, 2.2, 2.4, 2.6, 2.8, 3, 3, 3.2, 3.2, 3.2, 3.2] },
] };

/** Sunrise stairs: east leg north to the landing, west leg back south. */
const sunrise: Stairwell = { id: 'sunrise-u', look: 'wood', runs: [
  { box: [35.375, 58.375, 37.875, 61.375], climb: 'N', heights: [.2, .2, .2, .2, .4, .6, .6, .8, 1, 1.2, 1.4, 1.6] },
  { box: [32.875, 61.375, 37.875, 63.125], climb: null, heights: [1.6] },
  { box: [32.75, 58.375, 35.375, 61.375], climb: 'S', heights: [2, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.2, 3.2, 3.2, 3.2] },
] };

/** The south-east flight beside the lobby, climbing west. */
const southEast: Stairwell = { id: 'south-east', look: 'wood', runs: [
  { box: [53.375, 29.875, 59.375, 32.875], climb: 'W',
    heights: [.2, .2, .2, .4, .6, .8, .8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.4, 2.6, 2.8, 3, 3.2, 3.2, 3.2, 3.2, 3.2] },
] };

export const STAIRS_1F: Stairwell[] = [westDeck, sunrise, southEast];
/** No flight drawn on the 2F sheet starts on this floor; the mined east-wall climb is a phantomStairs entry. */
export const STAIRS_2F: Stairwell[] = [];
