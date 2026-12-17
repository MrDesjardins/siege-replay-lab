import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ApiError, listMatches } from '../api';
import { errorText, getEngagement, getMap3D, getMatch, getStatus, importMatches, isNotFound } from '../aim/data';
import { Theater } from '../aim/EngagementView';
import { aimHref } from '../aim/route';
import type { AimMatch, AimStatus, Map3D, PlayableEngagement } from '../aim/types';
import { movingActors, replay3DChoices, resolveReplay3DChoice, samePlayer, type Replay3DChoice, type TeammateEncounter } from '../lib/replay3d';
import type { DecodeEvent, DecodeRound, NativeRound } from '../types';
import { annotationKey } from '../lib/replayActivity';
import { buildRecapRound, type RecapRound } from '../roundRecap/model';
import { RailSection } from './ReviewRail';
import '../aim/aim.css';

type Index = { status: AimStatus; match?: AimMatch; needsUpdate?: boolean; missing?: boolean };

export default function Replay3D({ matchId, round, player, event, file, fileRevision, time, onTime, selectedEncounter, onEncounter,
  decoded, nativeRound, mapSlug,
  railHost = null, floor = null, onFloor, railCollapsed = false }: {
  matchId: string;
  decoded?: DecodeRound | null;
  nativeRound?: NativeRound | null;
  mapSlug?: string | null;
  round: number;
  player: string | null;
  event: DecodeEvent | undefined;
  file: string | null;
  fileRevision: string | null;
  /** The shared round cursor from Match Review, in round-elapsed seconds. */
  time?: number | null;
  /** Reports the encounter clock back so Replay and Coaching follow it. */
  onTime?: (t: number) => void;
  selectedEncounter: number | 'invalid' | null;
  onEncounter: (id: number) => void;
  /** Match Review's left rail; the encounter selector moves there. */
  railHost?: HTMLElement | null;
  floor?: string | null;
  onFloor?: (floor: string | null) => void;
  railCollapsed?: boolean;
}) {
  const [index, setIndex] = useState<Index | null>(null);
  const replay = useMemo(() => decoded && nativeRound && nativeRound.number === round && decoded.number === round &&
    file && fileRevision && mapSlug ? { slug: mapSlug, model: { ...buildRecapRound(decoded, nativeRound),
      effectKey: annotationKey('effect', matchId, round, mapSlug, fileRevision) } } : null,
    [matchId, decoded, nativeRound, round, file, fileRevision, mapSlug]);
  const [error, setError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);
  const [revision, setRevision] = useState(0);
  // Only a terminal `aim_auto_failed` consumes the automatic attempt; busy and
  // unverified responses re-arm for the next status change.
  const autoFailed = useRef(new Set<string>());
  const autoAttempted = useRef<string | null>(null);
  const autoKey = `${matchId}|${fileRevision ?? ''}`;
  const match = index?.match;
  const choices = useMemo(() => match && player ? replay3DChoices(match, matchId, round, player, event) : [],
    [match, matchId, round, player, event]);
  const current = resolveReplay3DChoice(choices, selectedEncounter, Boolean(event));

  useEffect(() => {
    if (!player) return;
    let active = true;
    let timer: number;
    const check = async () => {
      try {
        const [status, inventory] = await Promise.all([getStatus(), listMatches()]);
        if (!active) return;
        setUpdating(false);
        const saved = inventory.matches.find(item => item.id === matchId);
        if (!saved) throw new Error('The source replay is no longer in the replay folder.');
        if (file && fileRevision && saved.fileRevisions?.[file] !== fileRevision) {
          throw new Error('This replay file changed since it was decoded. Reopen the selected files before sharing an Aim moment.');
        }
        const pending = status.pending?.some((entry) => entry.matchId === matchId);
        if (status.importing || pending) {
          setIndex({ status, needsUpdate: pending });
          if (status.importing) {
            timer = window.setTimeout(() => void check(), 1500);
            return;
          }
          // At most one automatic POST per distinct status. Only a terminal
          // `aim_auto_failed` closes the attempt for this revision.
          const signature = JSON.stringify([
            autoKey,
            status.importing,
            status.pending?.map((entry) => `${entry.matchId}:${entry.reason}`) ?? [],
            status.lastErrors?.map((entry) => entry.matchId) ?? [],
          ]);
          if (!autoFailed.current.has(autoKey) && autoAttempted.current !== signature) {
            // Index on arrival instead of waiting for the button. Repeats
            // coalesce on the server, and a failed fingerprint is refused.
            autoAttempted.current = signature;
            setUpdating(true);
            setImportError(null);
            try {
              await importMatches({ matches: [matchId], auto: true });
            } catch (reason) {
              if (reason instanceof ApiError && reason.status === 409) {
                // Busy or not yet verified: re-arm on the next status change.
                // A failed fingerprint is terminal for this revision.
                if (reason.code === 'aim_auto_failed') autoFailed.current.add(autoKey);
              } else {
                if (active) setImportError(errorText(reason));
              }
            } finally {
              if (active) setUpdating(false);
            }
          }
          if (active) timer = window.setTimeout(() => void check(), 1500);
          return;
        }
        try {
          const match = await getMatch(matchId, player);
          if (active) setIndex({ status, match });
        } catch (reason) {
          if (!isNotFound(reason)) throw reason;
          if (active) setIndex({ status, missing: true });
        }
      } catch (reason) {
        if (active) {
          setIndex(null);
          setError(errorText(reason));
        }
      } finally {
        // Never leave the preparing state stuck when a status/inventory
        // refresh fails (or an automatic attempt throws).
        if (active) setUpdating(false);
      }
    };
    void check();
    return () => { active = false; window.clearTimeout(timer); };
  }, [matchId, player, revision, file, fileRevision]);

  const refresh = () => {
    setIndex(null);
    setError(null);
    setRevision((value) => value + 1);
  };
  const failedScope = index?.status.failed?.find((entry) => entry.matchId === matchId)?.files;
  const updateIndex = async () => {
    setUpdating(true);
    setImportError(null);
    try {
      const force = index?.status.lastErrors?.some((entry) => entry.matchId === matchId) ?? false;
      const body: { matches: string[]; force?: boolean; files?: string[] } = { matches: [matchId], force };
      if (failedScope?.length) body.files = failedScope;
      await importMatches(body);
      refresh();
    } catch (reason) {
      setImportError(errorText(reason));
    } finally {
      setUpdating(false);
    }
  };
  const importFailure = index?.status.lastErrors?.find((entry) => entry.matchId === matchId);

  const encounterBody = (
    <div className="panel replay-3d__body">
      {!player ? <p>Choose a review player to look up this round’s encounters.</p> : error && <p role="alert">{error}</p>}
      {player && !index && !error && <p role="status">Checking the Aim index for this match and player…</p>}
      {index?.status.importing || updating ? <p role="status">Preparing 3D fights… Round replay remains available while the index finishes.</p>
        : (index?.needsUpdate || index?.missing) ? <>
          <p>{index.needsUpdate ? 'This match needs an Aim index update before its encounters can play.'
            : 'No Aim index was found for this match and player.'}</p>
          {importFailure && <p role="alert">{importFailure.error}</p>}
          {importError && <p role="alert">{importError}</p>}
          <button type="button" className="btn btn--primary" disabled={updating} onClick={() => void updateIndex()}>
            {importFailure || importError ? 'Retry indexing this match' : 'Index this match'}
          </button>
        </> : match && !choices.length ? <p>No encounters are indexed for {player} in round {round}. Try another round or review player.</p> : null}
      {match && selectedEncounter !== null && !current && <p role="alert">
        The requested encounter is unavailable for this replay revision, round and player. Choose an indexed encounter to continue.
      </p>}
      {choices.length > 0 && <>
        <label className="replay-3d__choice">Encounter
          <select value={current?.engagement.id ?? ''} onChange={(change) => onEncounter(Number(change.target.value))}>
            {!current && <option value="">Choose an indexed encounter</option>}
            {choices.map(({ engagement, reason }) => <option value={engagement.id} key={engagement.id}>
              {engagement.clock ?? 'Clock unknown'} · {engagement.enemy || 'Opponent unknown'} · {reason}
            </option>)}
          </select>
        </label>
        {(current || selectedEncounter === null) && <p>{current?.reason === 'selected event' ? 'Matched the selected timeline event by players, outcome and clock.'
          : selectedEncounter !== null && selectedEncounter === current?.engagement.id ? 'Showing your chosen encounter for this player and round.'
            : event ? 'No unique match for the selected timeline event. Choose an indexed encounter for this player and round.'
              : 'Showing an indexed encounter for this player and round.'}</p>}
      </>}
    <div className="replay-3d__actions">
        {current && <a className="btn btn--primary" href={aimHref({ view: 'engagement', id: current.engagement.id,
          matchId, round, player: current.engagement.playerProfileId ?? player, browse: 'all' })}>Open encounter in Aim</a>}
        <a className="btn btn--ghost" href={aimHref({ view: 'match', matchId, round, player })}>Round {round} in Aim</a>
        {(error || index?.needsUpdate || index?.missing) && <button type="button" className="btn btn--ghost" disabled={updating} onClick={refresh}>Check index again</button>}
      </div>
      <p className="aim-footnote" title="Eliminations come from the decoded feed. HP follows recorded updates in encounters with health coverage.">
        Eliminations and HP come from decoded feeds.
      </p>
      </div>
  );

  return (
    <section className="aim-root aim-root--embedded replay-3d" aria-label="Round encounter review" data-encounter-shortcuts>
      {railHost && current ? createPortal(
        <RailSection title="Encounter" kicker="3D & Aim" defaultOpen>{encounterBody}</RailSection>,
        railHost,
      ) : railCollapsed && current ? null : encounterBody}
      {current && match && player && index && <IndexedEncounter key={`${current.engagement.id}:${revision}`} choice={current}
        replay={replay} player={player} players={index.status.players} match={match}
        site={(decoded?.number === round && decoded.site?.trim()) || (nativeRound?.number === round && nativeRound.site?.trim()) || null} onRefresh={refresh}
        sharedTime={file && fileRevision ? time ?? null : null} onSharedTime={file && fileRevision ? onTime : undefined}
        floor={floor} onFloor={onFloor} railHost={railHost} railInline={!railCollapsed} />}
    </section>
  );
}

function IndexedEncounter({ choice, replay, player, players, match, site, onRefresh, sharedTime, onSharedTime, floor, onFloor, railHost, railInline = true }: {
  replay: { slug: string; model: RecapRound } | null;
  choice: Replay3DChoice; player: string; players: AimStatus['players']; match: AimMatch; site: string | null; onRefresh: () => void;
  sharedTime: number | null; onSharedTime?: (t: number) => void;
  floor: string | null; onFloor?: (floor: string | null) => void; railHost?: HTMLElement | null; railInline?: boolean;
}) {
  const [detail, setDetail] = useState<PlayableEngagement | null>(null);
  const [map, setMap] = useState<Map3D | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [teammates, setTeammates] = useState<Array<TeammateEncounter & { chosen: boolean }>>([]);
  const openTeammate = useMemo(() => (target: TeammateEncounter, chosen: boolean) => setTeammates((stack) => [...stack, { ...target, chosen }]), []);
  const row = choice.engagement;

  useEffect(() => {
    let active = true;
    getEngagement(row.id).then((data) => {
      if (!active) return;
      const e = data.engagement;
      const name = e.player || data.player || data.actors.find((actor) => actor.role === 'player')?.name;
      const profile = e.playerProfileId ?? data.playerProfileId;
      if (e.id !== row.id || e.matchId !== row.matchId || e.round !== row.round ||
          !(samePlayer(name, player) || (row.playerProfileId && profile === row.playerProfileId))) {
        setError('The indexed encounter no longer matches this round and review player. Check the index again.');
      } else {
        const participants = data.actors.filter((actor) => actor.role === 'player' || actor.role === 'enemy');
        if (!data.window || !movingActors({ ...data, actors: participants }).length) {
          setError('This encounter has no playable position tracks for the player or opponent. Choose another encounter or use the round replay.');
          return;
        }
        setDetail({ ...data, window: data.window });
        getMap3D(data.map).then((result) => { if (active) setMap(result); }).catch(() => { if (active) setMap(null); });
      }
    }).catch((reason) => { if (active) setError(isNotFound(reason) ? 'This encounter was replaced. Check the index again.' : errorText(reason)); });
    return () => { active = false; };
  }, [row, player]);

  if (error) return <div className="inline-status"><p role="status">{error}</p>
    <button type="button" className="btn btn--ghost" onClick={onRefresh}>Check index again</button></div>;
  if (!detail) return <div className="inline-status" role="status">Loading encounter tracks…</div>;
  const target = teammates.at(-1);
  const source = teammates.at(-2)?.detail.engagement.id ?? row.id;
  return <>
    {target && <div className="replay-3d__actions aim-inline-perspective">
      <button type="button" className="btn btn--ghost" onClick={() => setTeammates((stack) => stack.slice(0, -1))}>Back to source encounter</button>
      <a className="btn btn--ghost" href={aimHref({ view: 'engagement', id: target.detail.engagement.id,
        player: target.player, matchId: row.matchId, round: row.round, from: source, chosen: target.chosen,
        at: target.detail.engagement.t })}>Open teammate encounter in Aim</a>
    </div>}
    <Theater key={`${teammates.length}:${target?.detail.engagement.id ?? row.id}`} detail={target?.detail ?? detail} match={target?.match ?? match}
      replay={replay && map?.map === replay.slug && (!target || (target.detail.engagement.round === row.round &&
        target.detail.engagement.matchId === row.matchId && target.detail.map === replay.slug)) ? replay.model : null}
      map={map} players={players} player={target?.player ?? row.playerProfileId ?? player} roundScope={row.round} embedded site={site}
      initialEvent={Boolean(target) || choice.reason === 'selected event'} source={target ? { id: source, chosen: target.chosen } : undefined}
      sharedTime={sharedTime} onSharedTime={onSharedTime}
      floor={floor} onFloor={onFloor} railHost={railHost} railInline={railInline}
      onOpenTeammate={openTeammate} />
  </>;
}
