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
  const status = native?.validation.status ?? null;
  const chipState = !native ? 'off' : status === 'validated' ? 'on' : 'warn';
  return (
    <div className="evidence-badges">
      <span
        className={`evidence-chip evidence-chip--${chipState}`}
        title={
          !native
            ? 'Native tracks are not loaded. The event feed is a separate source and carries no positions.'
            : status === 'validated'
              ? `Native tracks loaded and validated across ${rounds} decoded rounds. Mapped pawns: ${pawns?.count ?? 0}/${pawns?.total ?? rounds}.`
              : `Native tracks loaded but not validated (${status ?? 'unknown status'}). ${rounds} decoded rounds; mapped pawns: ${pawns?.count ?? 0}/${pawns?.total ?? rounds}. Open the checks below for the failing round.`
        }
      >
        <span className="evidence-chip__dot" />
        {!native
          ? 'Native tracks not loaded'
          : status === 'validated'
            ? `Native tracks validated · ${pawns?.count ?? 0}/${pawns?.total ?? rounds} · ${rounds} rounds`
            : `Native tracks loaded · not validated (${status ?? 'unknown'}) · ${rounds} rounds`}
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
        <summary>Why the position evidence is missing</summary>
        <p>Native tracks are not loaded for this selection. The decoded event feed is shown separately and carries no positions, headings or floors.</p>
      </details>
    );
  }
  const status = native.validation.status;
  const rounds = native.rounds.length;
  const pawns = pawnsMapped(native);
  const source = native.source ?? 'native replay';
  const resolvedMap = matchMap(native);
  const shownMap = map && !/^Map\(/.test(map) ? map : resolvedMap.name;
  const provenance = native.provenance && typeof native.provenance === 'object'
    ? native.provenance as Record<string, unknown>
    : {};
  const extractor = String(provenance.extractor ?? native.extractor ?? '—');
  const files = Array.isArray(provenance.files) ? provenance.files.map(String) : [];
  const revision = typeof provenance.roundMetadataHash === 'string' ? provenance.roundMetadataHash : null;
  const builtAt = typeof provenance.builtAt === 'string' ? provenance.builtAt : null;
  const validated = status === 'validated';
  return (
    <details className="evidence-disclosure">
      <summary>
        How this replay was checked — {validated ? 'validated' : 'loaded but not validated'} native tracks,
        {' '}{rounds} rounds. Open for source, build and check meanings.
      </summary>
      <div className="evidence-disclosure__body">
        <p className="evidence-disclosure__note">
          {validated
            ? 'Native tracks loaded and passed the validation checks below. Positions are present; visibility is not recorded.'
            : `Native tracks loaded but validation reported "${status}". Positions are still shown, but at least one round failed a check below. This is not the same as missing tracks.`}
        </p>
        <dl className="evidence-facts">
          <div><dt>Source</dt><dd>{source}</dd></div>
          <div><dt>Replay files</dt><dd>{files.length
            ? `${files.slice(0, 2).join(', ')}${files.length > 2 ? `, and ${files.length - 2} more` : ''}`
            : 'not reported'}</dd></div>
          <div><dt>Capture build</dt><dd>{build ?? 'not reported'}</dd></div>
          <div><dt>Decoder</dt><dd><code>{extractor}</code></dd></div>
          <div><dt>Map</dt><dd>{shownMap}{resolvedMap.inferred ? ` (${resolvedMap.note ?? 'inferred'})` : ''}</dd></div>
          <div><dt>Metadata revision</dt><dd>{revision ? <code title={revision}>{revision.slice(0, 12)}</code> : 'not reported'}</dd></div>
          {builtAt ? <div><dt>Decoded at</dt><dd>{builtAt}</dd></div> : null}
          <div><dt>Pawns mapped</dt><dd>{pawns.count}/{pawns.total} in the weakest round</dd></div>
        </dl>
        <p className="evidence-disclosure__note">
          Checks compare the decoded feed with the resampled tracks. Pawns counts player entities matched to
          the roster. <strong>Victims stop ≤2 s</strong> is the share of kills whose victim stops moving
          within two seconds of the feed time. <strong>Kills &lt;45 m</strong> is the share whose recorded
          positions are a plausible distance apart. <strong>Killer heading ≤30°</strong> is the share where
           the killer's recorded heading points within 30° of the victim. A check marked "not assessed" was
           skipped. A required check can fail when the measurement is unavailable. The event feed remains a separate source and this replay
          does not record visibility.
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
                   ? item.pass ? 'not assessed' : 'no measurement · failed'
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
