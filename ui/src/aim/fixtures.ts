import type { AimMatch, AimOverview, AimStatus, EngagementDetail, EngagementSummary, Map3D, TrackSample } from './types';

const player = 'CopperComet';
const enemy = 'MossLantern';
const playedAt = new Date().toISOString();
const matchId = 'synthetic-01';
const referenceMatchId = 'synthetic-02';
const validation = { status: 'partial' as const, excludedRounds: [2], reasons: { 2: ['Pawn mapping 9/10'] } };
const info = { matchId, name: 'Synthetic aim review', playedAt, map: 'coastline', mapName: 'Coastline', score: { us: 2, them: 0 }, won: true, validation };
const duel: EngagementSummary = {
  id: 1, matchId, player, playerProfileId: 'demo-comet', enemy, round: 1, clock: '2:15', t: 76, enemyOp: 'Smoke', playerOp: 'Ash',
  outcome: 'won', eventClass: 'duel', confidence: 'kill_anchored', distanceM: 6, distanceKind: '3d', distanceSource: 'anchor', elevationRel: 'same floor', role: 'peeker',
  headshot: true, motion: 'moving', horizontalErrorDeg: 8, horizontalErrorHead: 3.4, minAbsError2sDeg: 1.2,
  timeToAlignMs: 180, facingKiller: null, maxYawGapMs: 40, playerDeathT: null, enemyDeathT: 76, contactSource: 'detected',
  playerKilled: true, playerDied: false,
  pitchDeg: -3.6, verticalErrorDeg: -3.6, verticalErrorHead: -1.5, plotVerticalErrorHead: -1.5, plotVerticalErrorDeg: -3.6, plotYawSource: 'b803', verticalErrorKillDeg: 0.8,
  horizontalErrorKillDeg: 1.1, horizontalErrorKillHead: 0.5, killPlotComputed: true, plotKillT: 76, plotKillHorizontalErrorHead: 0.5, plotKillHorizontalErrorDeg: 1.1, yawSource: 'b803', killYawSource: 'b803', plotKillVerticalErrorHead: 0.4, plotKillVerticalErrorDeg: 0.8, plotKillYawSource: 'b803',
};
const noPitchPair = {
  pitchDeg: null, verticalErrorDeg: null, verticalErrorHead: null, plotVerticalErrorHead: null,
  plotVerticalErrorDeg: null, plotYawSource: null, pitchKillDeg: null, verticalErrorKillDeg: null,
  horizontalErrorKillDeg: null, horizontalErrorKillHead: null, killYawSource: null,
  killPlotComputed: true, plotKillT: null, plotKillHorizontalErrorHead: null, plotKillHorizontalErrorDeg: null,
  plotKillVerticalErrorHead: null, plotKillVerticalErrorDeg: null, plotKillYawSource: null,
};
const sparseReasons = {
  plotVerticalErrorHead: 'no observed pitch at the opening yaw tick',
  horizontalErrorKillDeg: 'no stored horizontal reading at the elimination anchor',
  plotKillVerticalErrorHead: 'no stored heading and observed pitch pair at the elimination anchor',
};
const contact: EngagementSummary = {
  ...duel, id: 2, round: 2, t: 140, clock: '1:10', eventClass: 'contact', confidence: 'proximity_only', outcome: 'none',
  headshot: null, playerKilled: false, enemyDeathT: null, timeToAlignMs: null, excluded: true, excludedReason: 'Pawn mapping 9/10',
  ...noPitchPair,
  reasons: { plotVerticalErrorHead: sparseReasons.plotVerticalErrorHead,
    horizontalErrorKillDeg: 'proximity-only contact: no elimination to anchor on',
    plotKillVerticalErrorHead: 'proximity-only contact: no elimination to anchor on' },
};
const mirror: EngagementSummary = {
  ...duel, id: 3, player: enemy, playerProfileId: 'demo-lantern', enemy: player, playerOp: 'Smoke', enemyOp: 'Ash',
  outcome: 'lost', headshot: null, playerKilled: false, playerDied: true, playerDeathT: 76, enemyDeathT: null,
};
const referenceInfo = { ...info, matchId: referenceMatchId, name: 'Synthetic sparse aim review', map: 'bank', mapName: 'Bank',
  validation: { status: 'validated' as const, excludedRounds: [], reasons: {} } };
const reference: EngagementSummary = {
  ...mirror, id: 4, matchId: referenceMatchId, t: 112, clock: '1:53', playerDeathT: 112, contactSource: 'fallback',
  ...noPitchPair, reasons: sparseReasons,
};
const roster = [{ name: player, profileId: 'demo-comet' }, { name: enemy, profileId: 'demo-lantern' }];
const duelRate = { mean: 0.67, lo: 0.22, hi: 0.97, n: 1, successes: 1 };
const headshot = { ...duelRate, known: 1 };

export const status: AimStatus = {
  matchesInRoot: 2, matchesStored: 2, importing: false, pending: [], lastErrors: [],
  defaultPlayer: player, players: [{ ...roster[0], matches: 2, isRecorder: true, aliases: ['CopperKite'] }, { ...roster[1], matches: 2 }],
};

export const match: AimMatch = {
  player, match: info, roster,
  rounds: [
    { round: 1, side: 'Attack', site: 'Lounge', operator: 'Ash', won: true, engagements: [duel], validated: true },
    { round: 2, side: 'Attack', site: 'Kitchen', operator: 'Ash', won: true, engagements: [contact], validated: false, validationReasons: validation.reasons[2] },
  ],
  summary: { kills: 1, deaths: 0, duelWin: duelRate, headshot, medianAbsErrorDeg: 8 },
  feedback: [{ text: 'Compare how the placement changes before the elimination.', tone: 'info', engagementIds: [1] }],
};

const referenceMirror: EngagementSummary = { ...duel, id: 5, matchId: referenceMatchId, t: 112, clock: '1:53', enemyDeathT: 112, contactSource: 'fallback',
  ...noPitchPair, reasons: sparseReasons };
const matchFor = (info: AimMatch['match'], row: EngagementSummary): AimMatch => ({
  ...match, player: row.player!, match: info, rounds: [{ ...match.rounds[0], side: row.player === enemy ? 'Defense' : 'Attack', operator: row.playerOp, engagements: [row] }], feedback: [],
  summary: { ...match.summary, kills: Number(Boolean(row.playerKilled)), deaths: Number(Boolean(row.playerDied)) },
});

const moss = (who?: string | null) => who === enemy || who === 'demo-lantern';
export function fixtureMatch(id: string, who?: string | null) {
  if (id === matchId) return moss(who) ? matchFor(info, mirror) : match;
  if (id === referenceMatchId) return matchFor(referenceInfo, moss(who) ? reference : referenceMirror);
  return null;
}

export const overview: AimOverview = {
  player, totals: { matches: 2, rounds: 3, engagements: 2, kills: 2, deaths: 0 },
  kpis: [{ key: 'duel_win', label: 'Duel win rate', unit: '%', value: null, lo: null, hi: null, n: 1, minN: 5,
    reason: 'One measured duel; needs five.', trend: [{ matchId, playedAt, value: 1, n: 1 }], rolling: [{ index: 1, playedAt, value: 1, n: 1 }] }],
  plot: {
    points: [{ engagementId: duel.id, matchId, round: duel.round, clock: duel.clock, t: duel.t, outcome: duel.outcome,
      playerOp: duel.playerOp, enemyOp: duel.enemyOp, side: 'Attack', distanceM: duel.distanceM, distanceBand: '5-10 m',
      motion: duel.motion, role: duel.role, contactSource: 'detected', horizontalErrorHead: duel.horizontalErrorHead!,
      verticalErrorHead: duel.plotVerticalErrorHead!, horizontalErrorDeg: duel.horizontalErrorDeg,
      verticalErrorDeg: duel.verticalErrorDeg ?? null, yawSource: 'b803', headshot: true,
      kill: { t: 76, horizontalErrorHead: duel.horizontalErrorKillHead!, verticalErrorHead: duel.plotKillVerticalErrorHead!,
        horizontalErrorDeg: duel.horizontalErrorKillDeg!, verticalErrorDeg: duel.plotKillVerticalErrorDeg!, yawSource: 'b803' } }],
    coverage: { total: 2, plotted: 1, missingHorizontal: 0, missingPaired: 1, killPlotted: 1 },
  },
  recent: [{ ...info, rounds: 2, engagements: 1, kills: 1, deaths: 0, duelWin: 1, headshots: 1 },
    { ...referenceInfo, rounds: 1, engagements: 1, kills: 1, deaths: 0, duelWin: 1, headshots: 0 }],
  breakdowns: [{ key: 'distance_band', label: 'Distance', rows: [{ value: '5–10 m', n: 1, duelWin: duelRate, headshot, medianAbsErrorDeg: 8 }] }],
  focus: [], locked: [{ tier: 'C', label: 'Stance-aware aim', reason: 'Candidate stance transitions are not grouped yet; initial stance and coverage need labelled footage.' }],
  thresholds: { kpiMinN: 5, groupMinN: 10, focusMinN: 10, biasMinN: 15 },
};
export function fixtureOverview(who?: string | null): AimOverview {
  if (!moss(who)) return overview;
  return { ...overview, player: enemy, totals: { ...overview.totals, rounds: 2, kills: 0, deaths: 2 }, kpis: [], breakdowns: [], plot: undefined,
    recent: overview.recent.map((m) => ({ ...m, rounds: 1, kills: 0, deaths: 1, duelWin: 0, headshots: 0 })) };
}

function detail(engagement: EngagementSummary): EngagementDetail {
  const end = engagement.t;
  const sparse = engagement.matchId === referenceMatchId;
  const t0 = end - (sparse ? 2.4 : 2);
  const eliminated = (engagement.enemyDeathT ?? engagement.playerDeathT) != null;
  const t1 = end + (sparse ? 0.2 : 0.5);
  const contactT = end - (sparse ? 2 : 1);
  const track = (isComet: boolean): TrackSample[] => Array.from({ length: Math.round((t1 - t0) * 30) + 1 }, (_, i): TrackSample => {
    const t = Math.round((t0 + i / 30) * 1000) / 1000;
    if (isComet && !sparse && i > 7 && i < 17) return [t, null, null, null, null];
    const pitch = sparse || engagement.id === 2 || (i >= 48 && i <= 54) ? null : 1.2 + (i - 60) * 0.16;
    return isComet ? [t, -4 + i / 40, -1, 0, i >= 45 && i <= 52 ? null : 3 + i / 12, pitch]
      : [t, 3, 0.4 - i / 160, 0, 165, sparse || engagement.id === 2 ? null : i % 2 === 0 ? 0.8 : null];
  }).filter((row) => isComet || !eliminated || row[0] <= end);
  const comet = engagement.player === player;
  const supportingTrack = (x: number, y: number, z: number, yaw: number, deathT: number | null = null) =>
    track(true).filter(([t]) => deathT == null || t <= deathT).map(([t], i): TrackSample =>
      [t, x + i * 0.007, y, z, yaw]);
  const supportingActors = [
    { name: 'SilverWren', team: 0, side: 'Attack', operator: 'Sledge', role: comet ? 'teammate' : 'opponent',
      track: supportingTrack(-5.5, 1.8, 3.2, 20), deathT: null },
    { name: 'VioletMoth', team: 1, side: 'Defense', operator: 'Mute', role: comet ? 'opponent' : 'teammate',
      track: supportingTrack(5.4, -2.2, 0, 175, end - .3), deathT: end - .3 },
    { name: 'SlateFinch', team: 0, side: 'Attack', operator: 'Thermite', role: comet ? 'teammate' : 'opponent',
      track: supportingTrack(-5.8, 1.4, 0, -10), deathT: null },
    { name: 'AmberRook', team: 1, side: 'Defense', operator: 'Bandit', role: comet ? 'opponent' : 'teammate',
      track: supportingTrack(5.7, 2.1, 0, 195), deathT: null },
  ];
  return {
    engagement, map: sparse ? referenceInfo.map : info.map, mapName: sparse ? referenceInfo.mapName : info.mapName,
    window: { t0, t1, contactT, killT: eliminated ? end : null },
    actors: [
      { ...roster[0], team: 0, side: 'Attack', operator: 'Ash', role: comet ? 'player' : 'enemy', track: track(true), deathT: null },
      { ...roster[1], team: 1, side: 'Defense', operator: 'Smoke', role: comet ? 'enemy' : 'player', track: track(false), deathT: eliminated ? end : null },
      ...(!sparse && eliminated ? supportingActors : []),
    ],
    events: !eliminated ? [] : [
      ...(!sparse ? [
        { t: end - .72, type: 'plant', killer: 'SilverWren' },
        { t: end - .57, packetT: end - .57, type: 'locate', killer: enemy, timestampSource: 'feed_clock' },
        { t: end - .3, packetT: end - .24, type: 'kill', killer: 'SilverWren', victim: 'VioletMoth', timestampSource: 'packet', packetBracketed: false },
      ] : []),
      { t: end, packetT: end + (sparse ? .15 : .26), type: 'kill', killer: player, victim: enemy, headshot: true,
        timestampSource: sparse ? 'feed_clock' : 'packet', packetBracketed: sparse ? null : true },
    ],
    series: { yawError: [[t0, 11], [t0 + 0.2, 9], [t0 + 0.3, null], [t0 + 0.6, 8], [end - 0.1, 1.2]],
      verticalError: engagement.pitchDeg == null ? [] : [[t0, -8.4], [t0 + 0.2, -7.4], [t0 + 0.3, null], [end - 1, -3.6], [end - 0.1, 0.8]],
      distance: [[t0, 7], [t0 + 0.6, 6.7], [end - 0.1, 6]], speed: [] },
  };
}

export const engagements = new Map([duel, contact, mirror, reference, referenceMirror].map((e) => [e.id, detail(e)]));

export const demoMap: Map3D = {
  schema: 'map3d/1', map: info.map, registration: { status: 'approximate', method: 'Synthetic layout' },
  floors: [
    { name: '1F', sheet: 1, zBase: 0, height: 3, zBand: [-0.5, 2.5], image: '/blueprints/coastline-1.jpg',
      imageCorners: [[-9, 6], [9, 6], [9, -6], [-9, -6]], footprint: [[-9, 6], [9, 6], [9, -6], [-9, -6]],
      hatches: [], walls: [
        { a: [-9, -5], b: [9, -5], kind: 'solid', thickness: 0.3 },
        { a: [-9, 5], b: [9, 5], kind: 'solid', thickness: 0.3 },
        { a: [-8, -5], b: [-8, 5], kind: 'solid', thickness: 0.3 },
        { a: [8, -5], b: [8, 5], kind: 'solid', thickness: 0.3 },
        { a: [0, 2], b: [0, 5], kind: 'breakable', thickness: 0.2 },
        { a: [-6.5, 2.8], b: [-2, 2.8], kind: 'solid', thickness: 0.25 },
        { a: [2, -3], b: [6, -3], kind: 'breakable', thickness: 0.2 },
        { a: [6, -3], b: [6, -5], kind: 'solid', thickness: 0.25 },
        { a: [4, 2.8], b: [8, 2.8], kind: 'solid', thickness: 0.25 },
      ] },
    { name: '2F', sheet: 2, zBase: 3, height: 0.5, zBand: [2.5, 4], footprint: [], hatches: [], walls: [] },
  ],
  outside: { zBase: -0.3 },
};
