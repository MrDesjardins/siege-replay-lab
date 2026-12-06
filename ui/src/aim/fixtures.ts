import type { AimMatch, AimOverview, AimStatus, EngagementDetail, EngagementSummary, Map3D, TrackSample } from './types';

const player = 'CopperComet';
const enemy = 'MossLantern';
const playedAt = new Date().toISOString();
const matchId = 'synthetic-01';
const validation = { status: 'partial' as const, excludedRounds: [2], reasons: { 2: ['Pawn mapping 9/10'] } };
const info = { matchId, name: 'Synthetic aim review', playedAt, map: 'coastline', mapName: 'Coastline', score: { us: 2, them: 0 }, won: true, validation };
const duel: EngagementSummary = {
  id: 1, matchId, player, playerProfileId: 'demo-comet', enemy, round: 1, clock: '2:15', t: 76, enemyOp: 'Smoke', playerOp: 'Ash',
  outcome: 'won', eventClass: 'duel', confidence: 'kill_anchored', distanceM: 6, distanceKind: '3d', distanceSource: 'anchor', elevationRel: 'same floor', role: 'peeker',
  headshot: true, motion: 'moving', horizontalErrorDeg: 8, horizontalErrorHead: 3.4, minAbsError2sDeg: 1.2,
  timeToAlignMs: 180, facingKiller: null, maxYawGapMs: 40, playerDeathT: null, enemyDeathT: 76,
  pitchDeg: -3.6, verticalErrorDeg: -3.6, verticalErrorHead: -1.5, plotVerticalErrorHead: -1.5, verticalErrorKillDeg: 0.8,
};
const contact: EngagementSummary = {
  ...duel, id: 2, round: 2, t: 140, clock: '1:10', eventClass: 'contact', confidence: 'proximity_only', outcome: 'none',
  headshot: null, enemyDeathT: null, timeToAlignMs: null, excluded: true, excludedReason: 'Pawn mapping 9/10',
  pitchDeg: null, verticalErrorDeg: null, verticalErrorHead: null, verticalErrorKillDeg: null,
};
const duelRate = { mean: 0.67, lo: 0.22, hi: 0.97, n: 1, successes: 1 };
const headshot = { ...duelRate, known: 1 };

export const status: AimStatus = {
  matchesInRoot: 1, matchesStored: 1, importing: false, pending: [], lastErrors: [],
  defaultPlayer: player, players: [{ name: player, matches: 1, isRecorder: true, profileId: 'demo-comet', aliases: ['CopperKite'] }],
};

export const match: AimMatch = {
  player, match: info,
  rounds: [
    { round: 1, side: 'Attack', site: 'Lounge', operator: 'Ash', won: true, engagements: [duel], validated: true },
    { round: 2, side: 'Attack', site: 'Kitchen', operator: 'Ash', won: true, engagements: [contact], validated: false, validationReasons: validation.reasons[2] },
  ],
  summary: { kills: 1, deaths: 0, duelWin: duelRate, headshot, medianAbsErrorDeg: 8 },
  feedback: [{ text: 'Watch the crosshair settle as the enemy moves into view.', tone: 'info', engagementIds: [1] }],
};

export const overview: AimOverview = {
  player, totals: { matches: 1, rounds: 2, engagements: 1, kills: 1, deaths: 0 },
  kpis: [{ key: 'duel_win', label: 'Duel win rate', unit: '%', value: null, lo: null, hi: null, n: 1, minN: 5,
    reason: 'One measured duel; needs five.', trend: [{ matchId, playedAt, value: 1, n: 1 }], rolling: [{ index: 1, playedAt, value: 1, n: 1 }] }],
  recent: [{ ...info, rounds: 2, engagements: 1, kills: 1, deaths: 0, duelWin: 1, headshots: 1 }],
  breakdowns: [{ key: 'distance_band', label: 'Distance', rows: [{ value: '5–10 m', n: 1, duelWin: duelRate, headshot, medianAbsErrorDeg: 8 }] }],
  focus: [], locked: [{ tier: 'C', label: 'Stance-aware aim', reason: 'Stance is not decoded.' }],
  thresholds: { kpiMinN: 5, groupMinN: 10, focusMinN: 10, biasMinN: 15 },
};

function detail(engagement: EngagementSummary): EngagementDetail {
  const end = engagement.t;
  const t0 = end - 2;
  const track = (isPlayer: boolean): TrackSample[] => Array.from({ length: 76 }, (_, i): TrackSample => {
    const t = t0 + i / 30;
    if (isPlayer && i > 7 && i < 17) return [t, null, null, null, null];
    const pitch = engagement.pitchDeg == null || (i >= 48 && i <= 54) ? null : 1.2 + (i - 60) * 0.16;
    return isPlayer ? [t, -4 + i / 40, -1, 0, 3 + i / 12, pitch] : [t, 3, 0.4 - i / 160, 0, 165, 0.8];
  }).filter((row) => isPlayer || engagement.enemyDeathT == null || row[0] <= engagement.enemyDeathT);
  return {
    engagement, map: info.map, mapName: info.mapName,
    window: { t0, t1: end + 0.5, contactT: end - 1, killT: engagement.enemyDeathT ?? null },
    actors: [
      { name: player, team: 0, side: 'Attack', operator: 'Ash', role: 'player', track: track(true) },
      { name: enemy, team: 1, side: 'Defense', operator: 'Smoke', role: 'enemy', track: track(false) },
    ],
    events: engagement.enemyDeathT == null ? [] : [{ t: end, type: 'kill', killer: player, victim: enemy, headshot: true }],
    series: { yawError: [[t0, 11], [t0 + 0.2, 9], [t0 + 0.3, null], [t0 + 0.6, 8], [end - 0.1, 1.2]],
      verticalError: engagement.pitchDeg == null ? [] : [[t0, -8.4], [t0 + 0.2, -7.4], [t0 + 0.3, null], [end - 1, -3.6], [end - 0.1, 0.8]],
      distance: [[t0, 7], [t0 + 0.6, 6.7], [end - 0.1, 6]], speed: [] },
  };
}

export const engagements = new Map([duel, contact].map((e) => [e.id, detail(e)]));

export const demoMap: Map3D = {
  schema: 'map3d/1', map: info.map, registration: { status: 'approximate', method: 'Synthetic layout' },
  floors: [
    { name: '1F', sheet: 1, zBase: 0, height: 3, zBand: [-0.5, 2.5], image: '/blueprints/coastline-1.jpg',
      imageCorners: [[-9, 6], [9, 6], [9, -6], [-9, -6]], footprint: [[-9, 6], [9, 6], [9, -6], [-9, -6]],
      hatches: [], walls: [{ a: [-9, -5], b: [9, -5], kind: 'solid', thickness: 0.3 }, { a: [0, 2], b: [0, 5], kind: 'breakable', thickness: 0.2 }] },
    { name: 'Roof', sheet: 2, zBase: 3, height: 0.5, zBand: null, footprint: [], hatches: [], walls: [] },
  ],
  outside: { zBase: -0.3 },
};
