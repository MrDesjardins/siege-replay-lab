import { useEffect, useMemo, useRef, useState } from 'react';
import { errorText, getEngagement, getMap3D, getMatch, getStatus, isNotFound } from '../aim/data';
import { aimHref } from '../aim/route';
import { listMatches } from '../api';
import type { AimMatch, EngagementDetail, Map3D } from '../aim/types';
import { movingActors, replay3DChoices, samePlayer } from '../lib/replay3d';
import type { DecodeEvent } from '../types';

type Result<T> = { data: T } | { error: unknown };
const INDEX_STALE = 'The Aim index is being updated or was built from older replay data. Update this match in Aim before opening a 3D encounter.';

async function verifyIndex(matchId: string) {
  const [status, inventory] = await Promise.all([getStatus(), listMatches()]);
  if (!inventory.matches.some((match) => match.id === matchId)) throw new Error('The source replay is no longer in the replay folder.');
  if (status.importing || status.pending?.some((match) => match.matchId === matchId && match.reason === 'changed')) throw new Error(INDEX_STALE);
}

export function Replay3D({ matchId, round, player, event, onView }: {
  matchId: string;
  round: number;
  player: string | null;
  event: DecodeEvent | undefined;
  onView: (view: 'Native' | 'Blueprint' | 'Tracks') => void;
}) {
  const [retry, setRetry] = useState(0);
  const [opening, setOpening] = useState(false);
  const openRequest = useRef(0);
  useEffect(() => () => { openRequest.current += 1; }, []);
  const [matchResult, setMatchResult] = useState<Result<AimMatch> | null>(null);
  const match = matchResult && 'data' in matchResult ? matchResult.data : null;
  const choices = useMemo(() => match && player ? replay3DChoices(match, matchId, round, player, event) : [],
    [match, matchId, round, player, event]);
  const [selection, setSelection] = useState<{ event: DecodeEvent | undefined; id: number } | null>(null);
  const current = (selection?.event === event && choices.find((entry) => entry.engagement.id === selection?.id)) || choices[0];
  const id = current?.engagement.id;
  const [loaded, setLoaded] = useState<{ id: number; result: Result<EngagementDetail> } | null>(null);
  const checked = id === loaded?.id ? loaded?.result : null;
  const detail = checked && 'data' in checked ? checked.data : null;
  const slug = detail?.map;
  const [geometry, setGeometry] = useState<{ slug: string; result: Result<Map3D | null> } | null>(null);
  const map = slug && geometry?.slug === slug ? geometry.result : null;

  useEffect(() => {
    if (!player) return;
    let active = true;
    verifyIndex(matchId).then(() => getMatch(matchId, player)).then((data) => { if (active) setMatchResult({ data }); },
      (error) => { if (active) setMatchResult({ error }); });
    return () => { active = false; };
  }, [matchId, player, retry]);

  useEffect(() => {
    if (!id || !player) return;
    let active = true;
    getEngagement(id).then((data) => {
      if (!active) return;
      const row = data.engagement;
      const name = row.player || data.player || data.actors.find((actor) => actor.role === 'player')?.name;
      if (row.id !== id || row.matchId !== matchId || row.round !== round || (name && !samePlayer(name, player))) {
        setLoaded({ id, result: { error: new Error('The indexed encounter no longer matches the current round and player. Refresh the index before opening it.') } });
      } else {
        setLoaded({ id, result: { data } });
      }
    }, (error) => { if (active) setLoaded({ id, result: { error } }); });
    return () => { active = false; };
  }, [id, matchId, round, player, retry]);

  useEffect(() => {
    if (!slug || slug === 'unknown') return;
    let active = true;
    getMap3D(slug).then((data) => { if (active) setGeometry({ slug, result: { data } }); },
      (error) => { if (active) setGeometry({ slug, result: { error } }); });
    return () => { active = false; };
  }, [slug, retry]);

  const actors = detail ? movingActors(detail) : [];
  const mapMessage = !slug || slug === 'unknown' ? 'Map identity is unavailable in the index. The theater can still show tracks on a grid.'
    : !map ? 'Checking map geometry…'
      : 'error' in map ? 'Map geometry could not be loaded. The theater can still show tracks on a grid.'
        : !map.data || !map.data.floors.length || map.data.registration.status === 'unregistered'
          ? 'No aligned 3D geometry is ready. Try the theater’s track grid, or open Blueprint to inspect the floor plan.'
          : map.data.registration.status === 'fitted' ? 'Aligned map geometry available; this replay does not establish line of sight.'
            : 'Map alignment is approximate; use the floor plan for context, not to infer line of sight.';
  const refresh = () => {
    setMatchResult(null);
    setLoaded(null);
    setGeometry(null);
    setRetry((value) => value + 1);
  };

  return (
    <section className="panel replay-3d" aria-labelledby="replay-3d-title">
      <header className="panel__head">
        <div>
          <p className="eyebrow">Round {round} · {player ?? 'No player selected'}</p>
          <h2 id="replay-3d-title">Open a fight in 3D</h2>
        </div>
      </header>
      <div className="replay-3d__body">
        <p>Watch an indexed encounter from this round in Aim’s 3D theater. For full-round playback, use Native.</p>
        {!player ? <p>Choose a point-of-view player to look up encounters.</p> : !matchResult
          ? <p role="status">Checking the Aim index for this match and player…</p>
          : 'error' in matchResult ? <>
            <p>{isNotFound(matchResult.error) ? 'No Aim index was found for this match and player. Import or update the saved match in Aim, then check again.' : errorText(matchResult.error)}</p>
            <div className="replay-3d__actions">
              <a className="btn btn--primary" href={aimHref({ view: 'home' })}>Open Aim imports</a>
              <button type="button" className="btn btn--ghost" onClick={refresh}>Check again</button>
            </div>
          </> : choices.length === 0 ? <>
            <p>No encounters are indexed for this player in round {round}. Pick another round or player, or update the match in Aim if the replay files changed.</p>
            <div className="replay-3d__actions">
              <a className="btn btn--ghost" href={aimHref({ view: 'home', player })}>Open Aim imports</a>
              <button type="button" className="btn btn--ghost" onClick={refresh}>Check again</button>
            </div>
          </>
            : current && <>
              <label className="replay-3d__choice">Encounter
                <select value={current.engagement.id} disabled={opening} onChange={(change) => setSelection({ event, id: Number(change.target.value) })}>
                  {choices.map(({ engagement, reason }) => <option value={engagement.id} key={engagement.id}>
                    {engagement.clock ?? 'Clock unknown'} · {engagement.enemy || 'Opponent unknown'} · {reason}
                  </option>)}
                </select>
              </label>
              <p>{current.reason === 'selected event' ? 'Matched the selected timeline event by players, outcome and clock.'
                : current.reason === 'death' ? 'Showing a recorded death in this round. Select a different encounter above.'
                  : 'Showing an indexed encounter in this round. Select a different encounter above.'}</p>
              {checked && 'error' in checked ? <p>{isNotFound(checked.error) ? 'This encounter was removed or replaced by an import. Check the index again.' : errorText(checked.error)}</p>
                : !checked ? <p role="status">Checking encounter tracks…</p>
                  : !actors.length ? <p>This encounter has no playable position track. Try another indexed encounter, or use the round timeline below.</p>
                    : <dl className="replay-3d__coverage">
                      <div><dt>Playable tracks</dt><dd>{actors.join(', ')}.{detail?.actors.some((actor) => (actor.role === 'player' || actor.role === 'enemy') && !actors.includes(actor.name))
                        || !detail?.actors.some((actor) => actor.role === 'player') || !detail?.actors.some((actor) => actor.role === 'enemy')
                        ? ' One or both fighters lack playable tracks.' : ''}</dd></div>
                      <div><dt>Geometry</dt><dd>{mapMessage}</dd></div>
                    </dl>}
              <div className="replay-3d__actions">
                {actors.length > 0 && <button type="button" className="btn btn--primary" disabled={opening} onClick={async () => {
                  const request = ++openRequest.current;
                  setOpening(true);
                  try {
                    await verifyIndex(matchId);
                    if (request !== openRequest.current) return;
                    window.location.hash = aimHref({ view: 'engagement', id: current.engagement.id,
                      matchId, round, player: current.engagement.playerProfileId ?? player });
                  } catch (error) {
                    if (request === openRequest.current) setMatchResult({ error });
                  } finally {
                    if (request === openRequest.current) setOpening(false);
                  }
                }}>{opening ? 'Checking replay…' : 'Open 3D theater'}</button>}
                {checked && 'error' in checked && <button type="button" className="btn btn--ghost" onClick={refresh}>Check again</button>}
              </div>
            </>}
        <div className="replay-3d__actions">
          <button type="button" className="btn btn--ghost" onClick={() => onView('Native')}>Switch to Native</button>
          <button type="button" className="btn btn--ghost" onClick={() => onView('Blueprint')}>Open Blueprint</button>
        </div>
      </div>
    </section>
  );
}
