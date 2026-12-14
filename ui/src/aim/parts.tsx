import type { ReactNode } from 'react';
import { OperatorIcon } from '../components/OperatorIcon';
import { HealthBar } from '../components/HealthBar';
import { deg, elevationShort, fightRange, motionLabel, outcomeLabel, signedDeg, verticalDeg } from './format';
import { aimHref, type AimRoute } from './route';
import type { EngagementSummary, EventClass, MatchValidation } from './types';

export function Breadcrumbs({ items }: { items: { label: ReactNode; href?: string }[] }) {
  return (
    <nav className="aim-crumbs" aria-label="Breadcrumb">
      <ol>
        {items.map((item, i) => (
          <li key={i}>
            {item.href && i < items.length - 1 ? (
              <a href={item.href}>{item.label}</a>
            ) : (
              <span aria-current={i === items.length - 1 ? 'page' : undefined}>{item.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

const EVENT_LABELS = { contact: 'Close contact', team_kill: 'Team kill', suicide: 'Suicide', posthumous: 'Posthumous kill', unknown_killer: 'Unknown killer' } as const;

export function OutcomePill({ outcome, headshot, kind = 'duel' }: { outcome: string; headshot?: boolean | null; kind?: EventClass }) {
  const tone = kind === 'duel' ? outcome : 'none';
  return (
    <span className={`aim-outcome aim-outcome--${tone}`}>
      <span className="aim-outcome__glyph" aria-hidden="true">
        {tone === 'won' ? 'W' : tone === 'lost' ? 'L' : '-'}
      </span>
      {kind === 'duel' ? outcomeLabel(outcome) : EVENT_LABELS[kind]}
      {headshot ? <span className="aim-hs" title="Headshot kill">HS</span> : null}
    </span>
  );
}

export function eventClass(e: EngagementSummary): EventClass {
  if (e.eventClass) return e.eventClass;
  if (e.confidence === 'proximity_only') return 'contact';
  if (e.confidence !== 'kill_anchored') return 'unknown_killer';
  const reason = e.nonDuelReason?.toLowerCase();
  if (!reason) return 'duel';
  if (reason.includes('team')) return 'team_kill';
  if (reason.includes('suicide') || reason.includes('self')) return 'suicide';
  if (reason.includes('posthum') || reason.includes('dead')) return 'posthumous';
  return 'unknown_killer';
}

export const isFight = (e: EngagementSummary) => eventClass(e) === 'duel';
export const isContact = (e: EngagementSummary) => eventClass(e) === 'contact';
export const playerDied = (e: EngagementSummary) => e.playerDied ?? (e.outcome === 'lost' || e.outcome === 'traded');
export type EngagementBrowse = Extract<AimRoute, { view: 'engagement' }>['browse'];

export function ValidationChip({ validation }: { validation?: MatchValidation }) {
  if (!validation) return null;
  const label = { validated: 'Validated', partial: 'Partially validated', unvalidated: 'Unvalidated' }[validation.status];
  return <span className={`chip aim-validation aim-validation--${validation.status}`} title={validation.excludedRounds.length
    ? `Rounds ${validation.excludedRounds.join(', ')} excluded from stats` : undefined}>{label}</span>;
}

export function ExcludedChip({ reason }: { reason?: string | null }) {
  return <span className="chip aim-validation aim-validation--partial" title={reason ?? undefined}>Excluded from stats</span>;
}

const killRow = (e: EngagementSummary) => Boolean(e.playerKilled) && !e.playerDied;
const deathRow = (e: EngagementSummary) => Boolean(e.playerDied) && !e.playerKilled;
const tradeable = (e: EngagementSummary) => isFight(e) || eventClass(e) === 'posthumous';

/** True when the engine fell back to a fixed 2 s pre-kill anchor instead of a detected contact. */
export const estimatedContact = (e: EngagementSummary) => e.contactSource === 'fallback';
export const AIM_FALLBACK_LABEL = 'Heading 2 s before kill (est.)';

/**
 * The two rows of one mutual kill: same match, round and player, the same opponent, the player
 * killing in one row and dying in the other, with the two deaths within 3 s. One side may be the
 * `posthumous` row the engine keeps out of duel aggregates.
 */
export function isMutualTrade(a: EngagementSummary, b: EngagementSummary): boolean {
  if (a.id === b.id || a.matchId !== b.matchId || a.round !== b.round || a.enemy !== b.enemy) return false;
  if ((a.playerProfileId ?? a.player) !== (b.playerProfileId ?? b.player)) return false;
  if (!tradeable(a) || !tradeable(b) || (!isFight(a) && !isFight(b))) return false;
  if (Boolean(a.excluded) !== Boolean(b.excluded)) return false;
  const [kill, death] = killRow(a) && deathRow(b) ? [a, b] : killRow(b) && deathRow(a) ? [b, a] : [null, null];
  if (!kill || !death) return false;
  return Math.abs((kill.enemyDeathT ?? kill.t) - (death.playerDeathT ?? death.t)) <= 3;
}

export interface TradeCard {
  /** The row the card shows: the duel side of a pair. */
  e: EngagementSummary;
  /** The other side of the exchange, when both sides are stored as separate rows. */
  pair?: EngagementSummary;
  /** `pair` is the same opponent answering (or being answered), not an enemy teammate. */
  mutual: boolean;
}

/** Folds both rows of one exchange into a single card. */
export function combineTrades(engagements: EngagementSummary[]): TradeCard[] {
  const pairs = new Map<number, { pair: EngagementSummary; mutual: boolean }>();
  const used = new Set<number>();
  const link = (e: EngagementSummary, pair: EngagementSummary, mutual: boolean) => {
    pairs.set(e.id, { pair, mutual });
    used.add(e.id);
    used.add(pair.id);
  };
  // Mutual kills first; the duel row (preferring the kill side) leads the card.
  const leads = [...engagements.filter((e) => isFight(e) && killRow(e)), ...engagements.filter((e) => isFight(e) && !killRow(e))];
  for (const e of leads) {
    if (used.has(e.id)) continue;
    const pair = engagements.find((p) => !used.has(p.id) && isMutualTrade(e, p));
    if (pair) link(e, pair, true);
  }
  // Older imports: an enemy teammate answered the kill within the same exchange.
  for (const e of engagements) {
    if (used.has(e.id) || e.outcome !== 'traded' || !isFight(e) || !killRow(e)) continue;
    const pair = engagements.find((p) => p.id !== e.id && !used.has(p.id) && isFight(p) &&
      deathRow(p) && Boolean(p.excluded) === Boolean(e.excluded) &&
      (e.playerDeathT != null
        ? e.playerDeathT === p.playerDeathT && Math.abs(e.playerDeathT - p.t) < 0.1
        : p.outcome === 'traded' && p.enemy === e.enemy && Math.abs(e.t - p.t) < 0.1));
    if (pair) link(e, pair, false);
  }
  return engagements
    .filter((e) => pairs.has(e.id) || !used.has(e.id))
    .map((e) => ({ e, pair: pairs.get(e.id)?.pair, mutual: pairs.get(e.id)?.mutual ?? false }));
}

export function EngagementCard({ e, pair, mutual = false, selected = false, focused = false, onFocus, browse, player, roundScope, returnTo }: {
  e: EngagementSummary; pair?: EngagementSummary; mutual?: boolean; selected?: boolean; focused?: boolean; onFocus?: () => void;
  browse?: EngagementBrowse; player?: string | null; roundScope?: number; returnTo?: string;
}) {
  const err = e.horizontalErrorDeg;
  const kind = eventClass(e);
  const aimReason = e.reasons?.horizontalErrorDeg ?? e.nonDuelReason ?? 'No heading at contact';
  const kill = pair && !killRow(e) ? pair : e;
  const death = pair ? (kill === e ? pair : e) : undefined;
  const deathSide = death ?? e;
  const errClass = err === null ? 'na' : Math.abs(err) <= 5 ? 'good' : Math.abs(err) <= 20 ? 'mid' : 'bad';
  const link = (side: EngagementSummary) => aimHref({ view: 'engagement', id: side.id, browse, player, matchId: e.matchId, round: roundScope, returnTo });
  const traded = kind === 'duel' && (e.outcome === 'traded' || Boolean(pair));
  return (
    <div className={`aim-eng${selected ? ' is-selected' : ''}${focused ? ' is-focused' : ''} aim-eng--${kind === 'duel' ? e.outcome : 'none'}`}>
      <span className="aim-eng__op">
        <OperatorIcon operator={e.enemyOp} size={38} />
      </span>
      <span className="aim-eng__main">
        <span className="aim-eng__top">
          <OutcomePill kind={kind} outcome={e.outcome} headshot={kill.headshot} />
          <span className="aim-eng__clock">{e.clock ?? '—'}</span>
          {e.excluded ? <ExcludedChip reason={e.excludedReason} /> : null}
        </span>
        <a className="aim-eng__enemy aim-eng__link" href={link(e)} aria-label={`${kind === 'duel' ? outcomeLabel(e.outcome) : EVENT_LABELS[kind]} versus ${e.enemy}, open engagement theater`}>
          vs <strong>{e.enemy}</strong>
          <span className="aim-muted"> · {e.enemyOp ?? 'unknown op'}</span>
        </a>
        <span className="aim-eng__facts">
          <span title={e.reasons?.distanceM ?? 'Separation between the two players'}>{fightRange(e)}</span>
          <span title="Elevation relation">{elevationShort(e.elevationRel)}</span>
          {e.motion ? <span title="Your movement at the engagement">{motionLabel(e.motion)}</span> : null}
        </span>
        {e.healthAtAnchor && <span className="aim-eng__facts" aria-label="Health at the replay anchor">
          {e.healthAtAnchor.player && <span>You · <HealthBar health={e.healthAtAnchor.player} /></span>}
          {e.healthAtAnchor.enemy && <span>{e.enemy} · <HealthBar health={e.healthAtAnchor.enemy} /></span>}
        </span>}
        {traded ? (
          <span className="aim-eng__trade">
            {mutual ? <span>Mutual kill · traded with <strong>{e.enemy}</strong></span> : null}
            {death ? <><a href={link(kill)}>Kill · {kill.clock ?? '—'}</a><a href={link(death)}>Death · {death.clock ?? '—'}{death.enemy !== kill.enemy ? ` vs ${death.enemy}` : ''}</a></>
              : <span>{e.playerKilled && !e.playerDied ? 'Enemy teammate answered this kill' : e.playerDied && !e.playerKilled ? 'Teammate answered this death' : 'Kill and death in the same exchange'}</span>}
            {deathSide.facingKiller != null ? <span>{deathSide.facingKiller ? 'Facing killer' : 'Heading more than 30° off the killer'} before death</span> : null}
          </span>
        ) : null}
      </span>
      <span className={`aim-eng__err aim-eng__err--${errClass}`} title={err === null ? aimReason : `Horizontal offset of the recorded heading (+ = right), not a shot${estimatedContact(e) ? '; no contact detected, measured 2 s before the kill' : ''}`}>
        <span className="aim-eng__err-label">{estimatedContact(e) ? AIM_FALLBACK_LABEL.toLowerCase() : 'looking at contact'}</span>
        {err !== null ? <strong>{signedDeg(err)}</strong> : null}
        {e.verticalErrorDeg != null && <span className="aim-eng__err-sub">{verticalDeg(e.verticalErrorDeg)} vertical (est.)</span>}
        {err !== null && e.playerKilled && e.horizontalErrorKillDeg != null && <span className="aim-eng__err-sub"
          title="Horizontal offset of the recorded heading at the elimination anchor (outcome time, not the shot; the kill feed can trail the shot by about a second)">→ {signedDeg(e.horizontalErrorKillDeg)} heading at elimination{e.headshot === true ? ' · kill feed: headshot' : ''}</span>}
        <span className="aim-eng__err-sub">
          {err === null ? aimReason : e.timeToAlignMs !== null ? `${e.timeToAlignMs} ms align` : e.horizontalErrorHead !== null ? `${Math.abs(e.horizontalErrorHead).toFixed(1)} heads` : null}
        </span>
        {!traded && playerDied(e) && e.facingKiller != null ? <span className="aim-eng__err-sub">{e.facingKiller ? 'Facing killer' : 'Heading more than 30° off the killer'} before death</span> : null}
        {onFocus ? (
          <button
            type="button"
            className={`aim-eng__pick${focused ? ' is-active' : ''}`}
            aria-pressed={focused}
            aria-label={`${focused ? 'Selected for 3D Orbit' : 'Choose for 3D Orbit'}: round ${e.round} ${kind === 'duel' ? e.outcome : EVENT_LABELS[kind]} versus ${e.enemy}`}
            onClick={(event) => { event.preventDefault(); event.stopPropagation(); onFocus(); }}
          >
            {focused ? '3D selected' : 'Choose 3D'}
          </button>
        ) : null}
      </span>
    </div>
  );
}

export function FactGrid({ facts }: { facts: { label: string; value: ReactNode; hint?: string; tone?: string }[] }) {
  const unavailable = (fact: { value: ReactNode; tone?: string }) => fact.tone === 'na'
    || (typeof fact.value === 'string' && /^(not measured|n\/a|unknown|unavailable|—|-)$/i.test(fact.value.trim()));
  const measured = facts.filter((fact) => !unavailable(fact));
  const missing = facts.filter(unavailable);
  const grid = (list: typeof facts, className: string) => (
    <dl className={className}>
      {list.map((f) => (
        <div key={f.label} className={f.tone ? `is-${f.tone}` : undefined} title={f.hint}>
          <dt>{f.label}</dt>
          <dd>{f.value}</dd>
        </div>
      ))}
    </dl>
  );
  return (
    <>
      {measured.length ? grid(measured, 'aim-facts') : null}
      {missing.length ? <details className="aim-facts-unavailable" open>
        <summary>Unavailable measurements ({missing.length})</summary>
        {grid(missing, 'aim-facts aim-facts--na')}
      </details> : null}
    </>
  );
}

export { deg };
