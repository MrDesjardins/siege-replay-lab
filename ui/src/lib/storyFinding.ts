import type { CoachingFinding, CoachingStoryItem } from '../types';

/** Adapt a round-story item to the finding shape the map jump already accepts. */
export function findingFromStory(item: CoachingStoryItem, roundNumber: number): CoachingFinding {
  return {
    id: `story:${item.category}:${item.t ?? 'na'}:${roundNumber}`,
    category: item.category,
    severity: item.severity,
    impact: item.impact,
    title: item.title,
    whyItMatters: item.kind === 'spacing'
      ? 'A measured spread change is a moment to review, not proof that a player was exposed.'
      : '',
    round: item.jump?.round ?? roundNumber,
    t: item.t,
    clock: item.clock,
    phase: null,
    players: item.players,
    subject: null,
    evidence: item.evidence,
    jump: { ...item.jump, round: item.jump?.round ?? roundNumber },
  };
}
