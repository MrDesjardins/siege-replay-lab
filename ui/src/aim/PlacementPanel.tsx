import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { SeriesChart } from './charts';
import { errorText, getEngagement, getMatch, getOverview } from './data';
import { dateLabel, mapLabel, signedDeg, verticalDeg } from './format';
import { aimHref } from './route';
import { useClock, type PlaybackClock } from './theater/clock';
import { alignMoment, anchorTime, comparisonMoment, createPlacementModel, offsetLabel, PLACEMENT_RANGE, withinWindow, type AlignmentAnchor, type PlacementReading } from './theater/placement';
import { candidateSubject, classifyReference, REFERENCE_CRITERIA, referenceSubject, type ReferenceCriterion } from './theater/evidence';
import { POSITION_EVIDENCE_LABEL } from './theater/sample';
import type { AimMatch, AimStatus, PlayableEngagement, RecentMatch } from './types';
import { HealthBar } from '../components/HealthBar';
import { healthAt, type HealthReading } from '../lib/health';

const ROLES = ['player', 'enemy'] as const;
type PlacementModel = ReturnType<typeof createPlacementModel>;
type Load<T> = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; data: T };

const currentTime = (t: number) => `${t.toFixed(3)} s`;
/** How long before an elimination the last live reading may be to stay on screen at the kill. */
const HOLD_AFTER_ELIMINATION_S = 0.25;

export function PlacementPanel({ clock, detail, players, player, compare = true }: {
  clock: PlaybackClock; detail: PlayableEngagement; players: AimStatus['players']; player: string | null; compare?: boolean;
}) {
  const [reference, setReference] = useState<PlayableEngagement | null>(null);
  const defaultAnchor: AlignmentAnchor = detail.window.killT !== null ? 'elimination' : 'contact';
  const [anchor, setAnchor] = useState(defaultAnchor);
  return (
    <section className="aim-card aim-placement" aria-labelledby="aim-placement-title">
      <header className="aim-card__head">
        <div><p className="eyebrow">Live placement</p><h3 id="aim-placement-title">Crosshair relative to target</h3></div>
        <span className="aim-placement__scale">Fixed ±{PLACEMENT_RANGE}° · equal scales</span>
      </header>
      <PlacementMoments clock={clock} detail={detail} reference={reference} anchor={anchor} comparison={
        compare && <ReferencePicker detail={detail} player={player} players={players} anchor={anchor} onAnchor={setAnchor} onReference={setReference} />
      } />
      <details className="aim-fight-details aim-placement__about"><summary>How placement is estimated</summary><p className="aim-footnote">Estimates use paired replay positions and equal eye offsets from tracked feet. A nearby observed pitch can snap the paired readout by up to 50 ms; pitch is never interpolated or filled between samples. “Held heading” means the last recorded heading was carried for at most the sampling gap — it is not a new observation. Placement describes view direction in the replay’s coordinate convention; visibility and bullet trajectories are unavailable.</p></details>
    </section>
  );
}

function PlacementMoments({ clock, detail, reference, anchor, comparison }: {
  clock: PlaybackClock; detail: PlayableEngagement; reference: PlayableEngagement | null; anchor: AlignmentAnchor; comparison: ReactNode;
}) {
  const { t } = useClock(clock);
  const [historyOpen, setHistoryOpen] = useState(false);
  const model = useMemo(() => createPlacementModel(detail), [detail]);
  const refModel = useMemo(() => reference && createPlacementModel(reference), [reference]);
  const compatibility = useMemo(() => reference ? classifyReference(referenceSubject(detail), referenceSubject(reference)) : null, [detail, reference]);
  const time = comparisonMoment(model, refModel, t, anchor);
  const aligned = reference ? alignMoment(detail.window, reference.window, time, anchor) : null;
  const offset = anchorTime(detail.window, anchor);
  const relative = offset === null ? null : time - offset;
  const seek = (t: number) => {
    if (!withinWindow(detail.window, t)) return;
    clock.setPlaying(false);
    clock.seek(t);
  };

  return (
    <>
      <p className="aim-placement__clock">
        Playhead <strong>{currentTime(t)}</strong> elapsed
        {t !== time && <> · paired readout at <strong>{currentTime(time)}</strong> ({offsetLabel(time - t)} to a recorded pitch row)</>}
        {relative !== null && <> · <strong>{offsetLabel(relative)}</strong> from {anchor === 'elimination' ? 'elimination anchor' : detail.engagement.contactSource === 'fallback' ? 'fallback contact' : 'contact'}</>}
      </p>
      {(() => {
        // Same DOM in every state so scrubbing never changes the panel height.
        const snapshot = model.snapshot(time);
        const cutoff = model.eliminationCutoff;
        const last = snapshot.reason && !snapshot.readings ? model.lastLiveBefore(time) : null;
        // At or just after the elimination, keep the last live reading on screen (labeled) instead of blanking.
        const frozen = last !== null && cutoff !== null && time >= cutoff - 1e-9 && cutoff - last <= HOLD_AFTER_ELIMINATION_S;
        const shown = frozen ? model.snapshot(last!) : snapshot;
        return <>
          <p className={`aim-placement__status${frozen || shown.reason ? ' is-note' : ''}`} aria-live="off">
            {frozen ? <>Readings stop at the elimination ({currentTime(cutoff!)}). Showing the <strong>last live reading, {Math.round((cutoff! - last!) * 1000)} ms earlier</strong> at {currentTime(last!)}.</>
              : shown.reason ? <>{shown.reason}{last !== null && <> <button type="button" className="btn btn--ghost aim-placement__last"
                onClick={() => seek(last)}>Show last live placement ({offsetLabel(last - t)})</button></>}</>
              : sourcesText(model, shown.positions)}
          </p>
          <PlacementPair model={model} time={frozen ? last : time} sources={false} />
        </>;
      })()}
      {comparison}
      {reference && refModel && aligned && <div className="aim-placement__reference">
        <header className="aim-placement__reference-head">
          <div>
            <p className="eyebrow">Reference engagement</p>
            <strong>{mapLabel(reference.map, reference.mapName)} · Round {reference.engagement.round}</strong>
            {compatibility && <span className={`chip aim-validation aim-validation--${compatibility.compatible ? 'validated' : 'partial'}`}
              title={compatibility.notes.length ? compatibility.notes.join(' · ') : 'Same side, map, elevation, distance band and contact type'}>
              {compatibility.compatible ? 'Like-for-like' : 'Differs from this fight'}
            </span>}
          </div>
          <a href={aimHref({ view: 'engagement', id: reference.engagement.id, matchId: reference.engagement.matchId,
            round: reference.engagement.round, player: reference.engagement.playerProfileId ?? reference.engagement.player ?? refModel.actors.player?.name, browse: 'all' })}>Open reference ↗</a>
        </header>
        {aligned.state === 'missing-anchor' ? <p className="aim-muted">No comparable {anchor} anchor in one or both engagements.</p>
          : <p className="aim-placement__clock">{offsetLabel(aligned.offset)} from {anchor === 'elimination' ? 'elimination anchor' : reference.engagement.contactSource === 'fallback' ? 'fallback contact' : 'contact'} · {currentTime(aligned.time)} elapsed
            {aligned.state === 'out-of-range' && <> · <strong>Outside the reference playback window</strong> ({currentTime(reference.window.t0)}–{currentTime(reference.window.t1)})</>}
          </p>}
        <PlacementPair model={refModel} time={aligned.state === 'in-range' ? aligned.time : null} />
      </div>}
      <details className="aim-fight-details aim-placement__history" onToggle={(event) => setHistoryOpen(event.currentTarget.open)}>
        <summary>Placement history · recorded heading and pitch ticks</summary>
        {historyOpen && <>
          <p className="aim-footnote">Gaps are left blank. Select the chart to seek; the vertical line marks the paired readout time.</p>
          <PlacementHistory model={model} detail={detail} time={time} seek={seek} />
          {refModel && reference && aligned && aligned.state !== 'missing-anchor' && <>
            <h4>Reference history</h4>
            <PlacementHistory model={refModel} detail={reference} time={aligned.time} seek={(t) => {
              const back = alignMoment(reference.window, detail.window, t, anchor);
              if (back.state === 'in-range') seek(back.time);
            }} />
          </>}
        </>}
      </details>
    </>
  );
}

type Snapshot = ReturnType<PlacementModel['snapshot']>;
const EMPTY_READING: PlacementReading = { horizontal: null, vertical: null, yawEvidence: null, yawRecord: null };
const sourcesText = (model: PlacementModel, positions: Snapshot['positions']) => positions
  ? ROLES.map((role) => `${model.actors[role]?.name ?? role}: ${POSITION_EVIDENCE_LABEL[positions[role]]}`).join(' · ')
  : '';

/** Always renders both plots; without paired positions they stay empty instead of collapsing. */
function PlacementPair({ model, time, sources = true }: { model: PlacementModel; time: number | null; sources?: boolean }) {
  const snapshot = time === null ? null : model.snapshot(time);
  const readings = snapshot?.readings ?? null;
  return (
    <div className={`aim-placement__pair${readings ? '' : ' is-empty'}`}>
      {ROLES.map((role) => <PlacementPlot key={role} role={role} name={model.actors[role]?.name}
        health={healthAt(model.actors[role]?.health, time, model.actors[role]?.deathT)}
        target={model.actors[role === 'player' ? 'enemy' : 'player']?.name} reading={readings?.[role] ?? EMPTY_READING} live={Boolean(readings)} />)}
      {sources && <small className="aim-muted">{readings ? sourcesText(model, snapshot!.positions) : snapshot?.reason ?? 'No reading at this time.'}</small>}
    </div>
  );
}

function PlacementPlot({ role, name, target, reading, health, live = true }: { role: typeof ROLES[number]; name?: string; target?: string; reading: PlacementReading; health: HealthReading | null; live?: boolean }) {
  const { horizontal: h, vertical: v, yawEvidence, yawRecord } = reading;
  const coord = (value: number) => Math.max(-PLACEMENT_RANGE, Math.min(PLACEMENT_RANGE, value)) * 2;
  const clipped = [h, v].some((value) => value !== null && Math.abs(value) > PLACEMENT_RANGE);
  const describeYaw = yawEvidence === 'sample' ? `replay heading${yawRecord ? ` · record ${yawRecord}` : ''}`
    : yawEvidence === 'interpolated' ? 'interpolated heading' : yawEvidence === 'held' ? 'held heading' : '';
  return (
    <figure className={`aim-placement__fighter aim-placement__fighter--${role}`}>
      <figcaption><span>{role === 'player' ? 'Your crosshair' : 'Opponent’s crosshair'} · centre = on {target ?? 'the other fighter'}</span><strong>{name ?? 'Unknown fighter'} → {target ?? 'other fighter'}</strong><HealthBar health={health} /></figcaption>
      <svg viewBox="0 0 200 180" role="img" aria-label={`${name ?? role}: horizontal ${h === null ? 'unavailable' : signedDeg(h)}, estimated vertical ${v === null ? 'unavailable' : verticalDeg(v)}`}>
        <rect x={40} y={24} width={120} height={120} className="aim-placement__grid" />
        {[5, 15, 30].map((r) => <circle key={r} cx={100} cy={84} r={r * 2} className="aim-placement__grid" />)}
        <path d="M40 84h120M100 24v120" className="aim-placement__axes" />
        <text x={100} y={14} textAnchor="middle">High +30°</text>
        <text x={100} y={158} textAnchor="middle">Low −30°</text>
        <text x={35} y={88} textAnchor="end">−30° L</text>
        <text x={165} y={88}>R +30°</text>
        <circle cx={100} cy={84} r={3} className="aim-placement__target" />
        {h !== null && v !== null && <circle cx={100 + coord(h)} cy={84 - coord(v)} r={4.5}
          className={`aim-placement__point${yawEvidence === 'held' ? ' is-held' : ''}`} />}
        {/* One axis only: a line across the whole plot, because the other axis could be anywhere on it. */}
        {h !== null && v === null && <path d={`M${100 + coord(h)} 24v120`} className="aim-placement__partial" />}
        {v !== null && h === null && <path d={`M40 ${84 - coord(v)}h120`} className="aim-placement__partial" />}
        <text x={100} y={175} textAnchor="middle">{!live ? 'No paired reading' : h === null && v === null ? 'No axes measured' : h === null ? 'Left/right unknown' : v === null ? 'Height unknown · dashed line' : clipped ? 'Beyond scale · pinned' : 'Dot = crosshair'}</text>
      </svg>
      <dl>
        <div><dt>Horizontal</dt><dd>{h === null ? live ? 'Unavailable' : '—' : signedDeg(h)}</dd><small>{!live ? 'No paired positions at this time' : h === null ? 'No usable heading or bearing' : describeYaw}</small></div>
        <div><dt>Vertical · est.</dt><dd>{v === null ? live ? 'Unavailable' : '—' : verticalDeg(v)}</dd><small>{!live ? '—' : v === null ? h === null ? 'No usable pitch at this time' : 'No pitch here: the crosshair is somewhere on the dashed line' : 'Pitch on this row'}</small></div>
      </dl>
      <small className="aim-muted aim-placement__clip" aria-hidden={!(clipped && (h === null || v === null))}
        style={{ visibility: clipped && (h === null || v === null) ? 'visible' : 'hidden' }}>Value beyond scale · pinned</small>
    </figure>
  );
}

function PlacementHistory({ model, detail, time, seek }: { model: PlacementModel; detail: PlayableEngagement; time: number; seek: (t: number) => void }) {
  const history = useMemo(() => {
    const data = model.history();
    return ROLES.map((role) => ({ role, ...data[role], hasHorizontal: data[role].horizontal.some(([, v]) => v !== null),
      hasVertical: data[role].vertical.some(([, v]) => v !== null) }));
  }, [model]);
  const { t0, t1, contactT, killT } = detail.window;
  const markers = useMemo(() => [...(contactT === null ? [] : [{ t: contactT, kind: 'contact' }]),
    ...(killT === null ? [] : [{ t: killT, kind: 'kill' }])], [contactT, killT]);
  return <div className="aim-placement__history-grid">
    {history.map(({ role, horizontal, vertical, hasHorizontal, hasVertical }) => <div key={role} className={`aim-placement__fighter--${role}`}>
      <h4>{model.actors[role]?.name ?? role}</h4>
      <SeriesChart title={hasHorizontal ? 'Left / right' : 'Left / right · unavailable'} points={horizontal} t0={t0} t1={t1} time={time} unit="degrees" symmetric signedAngle
        historyOnly fixedRange={PLACEMENT_RANGE} markers={markers} onSeek={seek} format={signedDeg} />
      <SeriesChart title={hasVertical ? 'Low / high · estimated' : 'Low / high · unavailable'} points={vertical} t0={t0} t1={t1} time={time} unit="degrees" symmetric
        historyOnly fixedRange={PLACEMENT_RANGE} markers={markers} onSeek={seek} format={verticalDeg} />
    </div>)}
  </div>;
}

function ReferencePicker({ detail, player, players, anchor, onAnchor, onReference }: {
  detail: PlayableEngagement; player: string | null; players: AimStatus['players']; anchor: AlignmentAnchor;
  onAnchor: (value: AlignmentAnchor) => void; onReference: (value: PlayableEngagement | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState(player ?? players[0]?.profileId ?? players[0]?.name ?? '');
  const [matchId, setMatchId] = useState(detail.engagement.matchId);
  const [id, setId] = useState('');
  const [matches, setMatches] = useState<Load<RecentMatch[]>>({ state: 'loading' });
  const [match, setMatch] = useState<Load<AimMatch>>({ state: 'loading' });
  const [referenceStatus, setReferenceStatus] = useState<Load<null> | null>(null);
  const [filters, setFilters] = useState<Record<ReferenceCriterion, boolean>>({ side: true, map: true, elevation: true, distance: true, contact: true });
  const currentSubject = useMemo(() => referenceSubject(detail), [detail]);
  const options = players.map((p) => ({ id: p.profileId || p.name, name: p.name }));
  if (selectedPlayer && !options.some((p) => p.id === selectedPlayer)) options.unshift({ id: selectedPlayer, name: detail.engagement.player ?? selectedPlayer });

  useEffect(() => {
    if (!open || !selectedPlayer) return;
    let active = true;
    getOverview({ player: selectedPlayer }).then(({ recent }) => {
      if (!active) return;
      setMatches({ state: 'ready', data: recent });
      setMatchId((value) => recent.some((m) => m.matchId === value) ? value : recent[0]?.matchId ?? '');
    }).catch((e) => active && setMatches({ state: 'error', message: errorText(e) }));
    return () => { active = false; };
  }, [open, selectedPlayer]);

  useEffect(() => {
    if (!open || !selectedPlayer || matches.state !== 'ready' || !matches.data.some((m) => m.matchId === matchId)) return;
    let active = true;
    setMatch({ state: 'loading' });
    getMatch(matchId, selectedPlayer).then((data) => active && setMatch({ state: 'ready', data }))
      .catch((e) => active && setMatch({ state: 'error', message: errorText(e) }));
    return () => { active = false; };
  }, [open, matchId, selectedPlayer, matches]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    setReferenceStatus({ state: 'loading' });
    getEngagement(Number(id)).then((data) => {
      if (!active) return;
      if (!data.window) {
        setReferenceStatus({ state: 'error', message: 'This engagement has no playback window.' });
        return;
      }
      onReference({ ...data, window: data.window });
      setReferenceStatus({ state: 'ready', data: null });
    }).catch((e) => active && setReferenceStatus({ state: 'error', message: errorText(e) }));
    return () => { active = false; };
  }, [id, onReference]);

  const clearReference = () => { setId(''); onReference(null); setReferenceStatus(null); };
  const candidates = match.state === 'ready' && matches.state === 'ready' && match.data.match.matchId === matchId
    ? match.data.rounds.flatMap((r) => r.engagements.filter((row) => row.id !== detail.engagement.id).map((row) => ({
      row, round: r.round, side: r.side,
      compatibility: classifyReference(currentSubject, candidateSubject(row, r.side, match.data.match.map, match.data.match.mapName)),
    }))) : [];
  const activeFilters = REFERENCE_CRITERIA.filter(({ key }) => filters[key]);
  const visible = candidates.filter((candidate) => activeFilters.every(({ key }) => candidate.compatibility.flags[key]));
  const allCompatible = candidates.filter((candidate) => REFERENCE_CRITERIA.every(({ key }) => candidate.compatibility.flags[key])).length;
  const criterionCount = (key: ReferenceCriterion) => candidates.filter((candidate) => candidate.compatibility.flags[key]).length;

  useEffect(() => {
    if (!id) return;
    if (!visible.some((candidate) => String(candidate.row.id) === id)) {
      setId('');
      onReference(null);
      setReferenceStatus(null);
    }
  }, [id, onReference, visible]);

  return <details className="aim-fight-details aim-reference-picker" onToggle={(ev) => { if (ev.currentTarget.open) setOpen(true); }}>
    <summary>Compare with a reference engagement</summary>
    <div className="aim-reference-picker__fields">
      <label className="aim-field"><span>Reference player</span><select value={selectedPlayer} onChange={(ev) => {
        setSelectedPlayer(ev.target.value); setMatches({ state: 'loading' }); setMatch({ state: 'loading' }); clearReference();
      }}>{options.map((p) => <option value={p.id} key={p.id}>{p.name}</option>)}</select></label>
      <label className="aim-field"><span>Reference match</span><select value={matchId} disabled={matches.state !== 'ready' || !matches.data.length} onChange={(ev) => {
        setMatchId(ev.target.value); setMatch({ state: 'loading' }); clearReference();
      }}>
        {matches.state === 'ready' ? matches.data.length ? matches.data.map((m) => <option value={m.matchId} key={m.matchId}>{mapLabel(m.map, m.mapName)} · {dateLabel(m.playedAt, true)} · {m.name}</option>)
          : <option value="">No matches</option> : <option value={matchId}>{matches.state === 'error' ? 'Matches unavailable' : 'Loading matches…'}</option>}
      </select></label>
      <label className="aim-field"><span>Reference engagement</span><select value={id} disabled={!visible.length} onChange={(ev) => {
        clearReference(); setId(ev.target.value);
      }}><option value="">{match.state === 'loading' && matches.state !== 'error' && matchId ? 'Loading engagements…'
        : visible.length ? 'Choose engagement' : candidates.length ? 'No fights match these filters' : 'No other engagements'}</option>
        {visible.map(({ row, round, side, compatibility }) => <option value={row.id} key={row.id}>
          R{round}{side ? ` · ${side}` : ''} · {row.clock ?? currentTime(row.t)} · vs {row.enemy} · {row.confidence === 'proximity_only' ? 'Contact' : row.outcome}
          {' · '}{compatibility.compatible ? 'compatible' : compatibility.notes.join('; ')}
        </option>)}
      </select></label>
      <label className="aim-field"><span>Align by</span><select value={anchor} onChange={(ev) => onAnchor(ev.target.value as AlignmentAnchor)}>
        <option value="elimination">Elimination anchor</option><option value="contact">Contact anchor</option>
      </select></label>
    </div>
    <fieldset className="aim-reference-filters">
      <legend>Like-for-like filters</legend>
      <div className="aim-reference-filters__options">
        {REFERENCE_CRITERIA.map(({ key, label }) => <label key={key} className="aim-choice">
          <input type="checkbox" checked={filters[key]} onChange={(ev) => setFilters((prev) => ({ ...prev, [key]: ev.target.checked }))} />
          <span>{label}</span>
        </label>)}
      </div>
    </fieldset>
    <p className="aim-muted aim-reference-counts" role="status">
      {candidates.length
        ? <>{allCompatible} of {candidates.length} other fights match all five · showing {visible.length} with the selected filters.</>
        : match.state === 'loading' && matches.state !== 'error' && matchId ? 'Loading engagements…' : 'No other indexed fights in this match.'}
      {candidates.length ? <><br /><small>Side {criterionCount('side')}/{candidates.length} · Map {criterionCount('map')}/{candidates.length} · Elevation {criterionCount('elevation')}/{candidates.length} · Distance {criterionCount('distance')}/{candidates.length} · Contact {criterionCount('contact')}/{candidates.length}</small></> : null}
    </p>
    {(matches.state === 'error' || match.state === 'error' || referenceStatus?.state === 'error') && <p className="aim-muted" role="status">
      {matches.state === 'error' ? matches.message : match.state === 'error' ? match.message : referenceStatus?.state === 'error' ? referenceStatus.message : ''}
    </p>}
    {referenceStatus?.state === 'loading' && <p className="aim-muted" role="status">Loading reference playback…</p>}
  </details>;
}
