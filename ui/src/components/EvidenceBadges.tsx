import type { Coverage, NativePayload } from '../types';
import { matchMap } from '../lib/matchMap';
import { mappedPawns, validationText } from '../lib/evidence';
import './EvidenceBadges.css';

function pawnsMapped(native: NativePayload): { count: number; total: number } {
  return mappedPawns(native);
}

export function EvidenceBadges({ native }: { native: NativePayload | null }) {
  const pawns = native ? pawnsMapped(native) : null;
  const rounds = native?.rounds.length ?? 0;
  const status = native?.validation.status ?? 'unvalidated';
  return (
    <div className="evidence-badges">
      <span
        className={`evidence-chip evidence-chip--${native ? (status === 'validated' ? 'on' : 'warn') : 'off'}`}
        title={
          native
            ? `Native snapshot decode: ${status}. ${rounds} decoded rounds. Mapped pawns: ${pawns?.count ?? 0}/${pawns?.total ?? rounds}.`
            : 'Native tracks have not loaded yet. The event feed is a separate source.'
        }
      >
        <span className="evidence-chip__dot" />
        {native
          ? `Native tracks ${status === 'validated' ? 'validated' : status} · ${pawns?.count ?? 0}/${pawns?.total ?? rounds} · ${rounds} rounds`
          : 'Native tracks not loaded'}
      </span>
      <span className="evidence-chip evidence-chip--off" title="The native decode carries positions and heading, not a visibility channel.">
        <span className="evidence-chip__dot" />
        Visibility not recorded
      </span>
    </div>
  );
}

export function NativeEvidenceDisclosure({
  native,
  build,
  map,
  coverage,
}: {
  native: NativePayload | null;
  build?: string | null;
  map?: string | null;
  coverage: Coverage | null;
}) {
  if (!native) {
    return (
      <details className="evidence-disclosure">
        <summary>Evidence and provenance</summary>
        <p>Native tracks are not loaded. The decoded event feed is shown separately and carries no positions.</p>
      </details>
    );
  }
  const status = native.validation.status;
  const rounds = native.rounds.length;
  const pawns = pawnsMapped(native);
  const source = native.source ?? 'native replay';
  const resolvedMap = matchMap(native);
  const shownMap = map && !/^Map\(/.test(map) ? map : resolvedMap.name;
  const extractor = native.provenance && typeof native.provenance === 'object'
    ? String((native.provenance as Record<string, unknown>).extractor ?? native.extractor ?? '—')
    : native.extractor ?? '—';
  return (
    <details className="evidence-disclosure">
      <summary>
        Native tracks {status} · {pawns.count}/{pawns.total} · {rounds} rounds · evidence and provenance
      </summary>
      <div className="evidence-disclosure__body">
        <p className="evidence-disclosure__note">
          Source: {source}. Build: {build ?? 'not reported'}. Map: {shownMap}
          {resolvedMap.inferred ? ` (${resolvedMap.note ?? 'inferred'})` : ''}.
          Extractor: <code>{extractor}</code>. The event feed is a separate source; this replay does
          not record visibility.
        </p>
        <div className="evidence-table-wrap">
          <table className="evidence-table">
            <thead>
              <tr>
                <th>Round</th>
                <th>Pawns</th>
                <th>Victims stop ≤2 s</th>
                <th>Kills &lt;45 m</th>
                <th>Killer heading ≤30°</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {(native.validation.rounds ?? []).map((round) => (
                <tr key={String(round.round)}>
                  <td>R{round.round ?? '—'}</td>
                  <td>{validationText(native, round.round, 'ten_pawns_mapped')}</td>
                  <td>{validationText(native, round.round, 'victims_stop_within_2s')}</td>
                  <td>{validationText(native, round.round, 'kills_under_45m')}</td>
                  <td>{validationText(native, round.round, 'heading_within_30deg')}</td>
                  <td className={round.pass ? 'is-pass' : 'is-fail'}>{round.pass ? 'Pass' : 'Fail'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <details className="evidence-checks">
          <summary>Eligible samples, skipped checks and held poses</summary>
          <ul>
            {(native.validation.rounds ?? []).flatMap((round) => round.checks.map((item) => (
              <li key={`${round.round}-${item.name}`}>
                <strong>R{round.round} {item.name}</strong>: {item.value == null
                  ? 'not assessed'
                  : item.pass ? 'pass' : 'fail'} · {item.detail}
              </li>
            )))}
          </ul>
          <p>
            Track poses sit on a 5 Hz resampling grid produced by the decoder; they are not
            captured packets. Positions interpolated between resampled poses, and poses held
            through a gap, are drawn dashed and labelled with their age in the finding evidence.
            A heading with no yaw within 1.5 s is shown as unavailable, never estimated.
          </p>
        </details>
        <ul className="evidence-disclosure__caveats">
          <li>Visibility not recorded. Positions and heading only; no line of sight.</li>
          <li>Tracks are resampled to 5 Hz, so a track sample is a decoder estimate rather than an observed packet. Poses inside a gap longer than 1.5 s stay missing.</li>
          <li>Event feed positions unavailable. {coverage?.positions ? '' : 'Kill-feed facts are join-and-clock evidence, not a position source.'}</li>
          {(native.caveats ?? []).map((caveat) => <li key={caveat}>{caveat}</li>)}
        </ul>
      </div>
    </details>
  );
}
