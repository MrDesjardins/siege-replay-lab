# Weapon ammunition in saved replays

**Status:** decoded (native, build-gated) · **Build:** `Y11S4_Alpha05`, game code
`10050079` · **Source:** saved `.rec` files only · **Updated:** 2026-12-13.

The saved stream carries a per-weapon magazine-style counter. One recorded
decrement is one shot; an upward jump is a reload or a pickup. A decrement
that arrives in a multi-field update whose running total is unchanged is a
magazine/reserve transfer, not fire. Around an elimination, the credited
killer's own weapon usually shows a decrement. The counter's field name
(magazine vs. loaded magazine + chamber), the weapon identity, and HUD
agreement are **not** decoded. Weapon ownership is inferred from prefix refs,
not independently labeled.

This page separates **observed** replay values from **derived** series and
**inferred** ownership. Elapsed time is round-local seconds from the fitted
replay clock; it is separate from any feed clock label. Counter drops are
derived in source byte order. A transition whose projected time is
non-monotonic keeps its value change but loses its time instead of
reordering the samples.

## What was observed

Read-only probe over all 57 saved rounds under `Match-2026-12-12_*` in the local
`MatchReplay` folder. 56 parsed; one (`Match-2026-12-12_19-00-07-72232-R01.rec`)
crashes the bundled r6-dissect build in `PlayerStats` and is excluded. One
included round (`Match-2026-12-12_18-50-35-72232-R01.rec`, MatchType 13, 49
kills) is a non-standard respawn mode; its feed clocks do not map to a usable
elapsed time here, so it is excluded from the standard coverage numbers below
and reported separately.

- **Encoding.** The cleanest form is the standard 18-byte property record, the
  same shape as the player-HP property: `[0x23][weapon entity u32 LE][00 00 00
  00][77 CA 96 DE][04][value u32 LE]`. The value mirrors the ammo packet's first
  TLV value (verified 23/23, 22/22 and 19/19 weapons in three rounds). The
  packet itself is `77 CA 96 DE`, weapon entity at `-8`, zeros at `-4`, then
  `[0x04][value][0x22|0x23][hash]`. A `0x23` TLV whose value is an F0-prefix
  entity ref is a sub-object reference, not an ammo value, and is skipped.
- **Behaviour.** One decrement per shot in automatic bursts; a reload returns
  the counter to a fixed magazine size. Range over 28,694 observations in 56
  rounds: p50 18, p90 40, p99 98, max 160 (a few LMG-sized magazines). 2,288
  upward jumps across the probe corpus.
- **Kill correlation (probe).** 400/457 kills (87.5%) had a resolved killer
  weapon; 344/400 (86.0%) had a decrement in `[-3 s, +0.5 s]` around the kill,
  versus ~16–20% for null controls. The probe's denominator includes weapons
  that only ever appear before the first clock anchor, so a reimplementation
  that requires a timed sample reports a slightly different coverage.

## What this implementation reports

`research/native/weapon_ammo.py` decodes the `0xDE96CA77` standard property
records only. The property record is embedded in the ammo packet, so normal
packet updates are covered; the separate TLV-only fallback was removed because
it added no rows on the standard corpus and could mis-publish a non-magazine
TLV as a counter. Values above 250 (including `0xffffffff`) are untimed
unknowns, never a magazine. Per round it emits, for each weapon:

- `entity` (F0-prefix id), `owner` (player name or `null`), `ownerBasis`
  (`"prefix-ref inferred"` or `null`), `ownerRefDistance` (20 or 27);
- `samples` `[{t, tick, value, timeBasis, offset}]`, where `timeBasis` is
  `"group_tick"` (same snapshot-timer join as HP) or `"clock_anchor"`, and only
  samples with a supported time appear;
- `shots` (decrements with `rounds`), `reloads` (upward jumps, labelled
  "reload or pickup") and `transfers` (multi-field magazine/reserve moves).

For each feed kill it derives: the killer counter's drops strictly before the
kill within 3 s, its magazine at the kill, whether a reload or pickup was
recorded within 5 s after, the victim's magazine at death, and whether the
victim was likely mid-reload. A low magazine plus an upward jump within 2.5 s
after death is reported as a possible reload; absence of a jump stays
`unknown`, never "not reloading". Anything without a packet-timed elimination,
a resolved owner, or a fresh counter within 3 s stays `null` with a reason.
Nothing is inferred from the feed clock alone.

The per-kill summary requires the same packet-bracketed elimination time in
Live Review and the native payload, keyed by feed index; an elimination with
only a feed-clock or extrapolated time yields `no packet-timed elimination`.
The summary carries `timeBasis: "packet_bracketed"` and the packet tick. The
older asymmetric `[-3, +0.5]` window remains only as the research correlation
statistic (`correlation_drops`), never as a user-facing fired count.

### Timing

An ammo observation uses the same timer-group / snapshot-tick join as HP
(`group_tick`). Outside a snapshot-matched group it uses the existing clock
anchors (`clock_anchor`) only when the byte offset is bracketed by two anchors.
Out-of-span observations stay untimed; they are not extrapolated and they
break carry-forward freshness, so a later summary cannot claim a magazine
across them. On the 2026-12-12 corpus 1,162 standard-round observations were
untimed by this rule (2,706 more in the respawn round).

Samples and transitions are derived in source byte order. When a projected
time runs backwards relative to the last accepted time, the value change is
kept as a transition flagged `timeUnknown`; it is not reordered to create a
fake reload. Across the standard corpus 153 adjacent projected-time inversions
remain flagged in 50 of 55 rounds (154 including the respawn round).

### Owner join (inferred)

Each player's prefix block (the block that carries the profile UUID) enumerates
persistent entity refs. Those refs recur exactly 20 or 27 bytes before that
player's weapon-init blocks (`5F 85 CC 85`; weapon entity at `+9` for the
`0x1A` variant and `+16` for the `0x22` variant). Only those two observed
directional layouts name an owner: a ref that appears in exactly one player's
prefix block at `-20` or `-27` names that weapon. Two layouts naming different
players make the weapon unowned. Other distances exist in the corpus and are
kept as research counters only; they never create a join. The naive
"weapon-init order = roster order" pairing is **wrong** on this build and is
not used. The join is inferred; it is not checked against independent labels.

## Coverage on the 2026-12-12 corpus

Standard rounds only (55 rounds; the respawn round and the unreadable round are
excluded). These are the current implementation's produced payloads, not the
probe's broader feed-time analysis:

| Measure | Result |
|---|---|
| Eliminations (feed Death rows) | 408 |
| Packet-bracketed elimination times | 349 / 408 = 85.5% |
| Killer counter resolved and fresh | **251 / 408 = 61.5%** (72% of packet-timed) |
| Killer counter dropped strictly before the kill in 3 s | 248 / 408 = 60.8% |
| Killer magazine at the kill | 244 / 408 = 59.8% |
| Victim counter at death | 173 / 408 = 42.4% |
| Victim with a possible reload/pickup at death | 0 (none met the conservative low-plus-jump rule) |
| Timed weapon entities with an inferred owner | 942 / 1139 = 82.7% |
| Weapon samples / timed drops / reloads / reserve transfers | 24,232 / 20,177 / 2,157 / 1,112 |

The stricter totals follow the fixes: a packet-bracketed elimination time is
required, drops after the death are no longer counted as fired, only the
resolved killer weapon contributes, and the magazine must be a fresh reading
within 3 s with no intervening untimed observation. The earlier 86% figure
came from the probe's feed-time `[-3, +0.5]` association and an owner-only
resolution; that statistic is retained separately as `correlation_drops`. The
non-standard respawn round is excluded from these numbers only: it still
produces 49 native kill summaries, while the Live deaths list collapses to 11
eliminated players (10 with a packet-bracketed time). Its feed labels do not
map to a usable elapsed time, so it is not part of the standard statistic.

## Where it is used

- **Native payload.** A `native/1` round may include `ammo: {weapons, kills,
  coverage}`. `native_tracks/16` adds the corrected byte-order and freshness
  semantics; older caches need a fresh decode.
- **Aim.** Engagement actors for the followed player and the enemy may include
  `ammo: {entity, ownerBasis, samples: [[t, value]], shots, reloads}` clipped to
  the encounter. The Aim charts and scrubber draw shot and reload markers, and
  the fight brief shows one line per actor: "last recorded counter 39 at 143.6 s
  elapsed · 6 counter drops · 1 possible reload/pickup (inferred owner)". This
  is the recorded counter, not a per-bullet shot log.
- **Live Review and Match Review.** Each team death may carry `ammo`: the
  deaths panel and the event card name the subject, e.g. "Killer's counter
  dropped by 9 in the 3 s before · 12 left (inferred owner)" or "Your counter at
  death: 3 (inferred owner) · reload or pickup unknown". The inferred-owner
  qualifier is visible without hover, and an absence of a reload jump is
  "unknown", never "not reloading".
- **Coaching.** `low_ammo_death` fires only when the elimination is
  packet-timed, the victim's owner is unambiguous, the counter is fresh
  (≤3 s, no intervening untimed sample) and the magazine is ≤3. An unknown
  owner, stale counter or missing packet time produces no finding.

## What is not established

- **Field name and scale.** "Magazine", "loaded magazine + chamber" and
  "reserve" are not fully separable; the hash labels are inconsistent on reload
  packets and the first value can be off by the chambered round.
- **Which weapon.** No weapon name/id mapping is decoded; only entity ids.
- **Complete shot timing.** Packets can aggregate several rounds, so the
  counter is not a per-bullet event log. A decrement in the window is evidence
  of fired rounds, not of a hit or of aim at a specific target. The reported
  count is "the counter dropped by N", not "N rounds fired".
- **HUD agreement and owner join.** No synchronized HUD footage was used; the
  owner join is inferred and about 17% of timed weapons remain unowned.
- **Property vs. packet observations.** The property record is read from the
  packet region, but the old code also had a separate TLV-only fallback. That
  fallback was removed because it added zero standard-corpus rows and could
  publish a non-magazine field; whether a TLV-only observation can ever diverge
  from the property record remains open.
- **Respawn-mode clock.** The non-standard respawn round's feed clocks do not
  map to elapsed time here. Its native decode still emits kill summaries (49
  kill events), but it is excluded from the standard-corpus statistic.

## Reproduce

From the repository root, with `zstandard` installed and a local parser path:

```powershell
python -m unittest test_weapon_ammo
```

A one-round check:

```python
import json, subprocess
from pathlib import Path
from research.native import extract, weapon_ammo
rec = Path("<match folder>/<round>.rec")
raw = json.loads(subprocess.run(["<r6d parser>", str(rec)], capture_output=True, check=True).stdout)
stream = extract.load_stream(rec)
frames, anchors = extract.find_frames(stream), extract.parse_anchors(stream)
fit = extract.clock_fit(anchors)
ammo = weapon_ammo.tracks(stream, frames, raw,
                          time_for_tick=lambda tick: fit["a"] * tick + fit["b"],
                          anchors=anchors)
print(ammo["coverage"])
```

Set `SRL_AMMO_REC` to a local `.rec` to run the optional local-replay test. Raw
`.rec` files stay out of Git.

## One controlled capture would close the gaps

Two named players in a Custom round, fixed loadouts with known magazine sizes,
with the HUD ammo count and round clock visible: one fires three single shots,
the other a ten-round burst, each pauses and reloads, then they eliminate each
other or a bot. Annotate the fire, reload and kill times. That single capture
would confirm the per-shot decrement, the magazine size, the reload jump, the
field name, the byte-order transition rule and the killer-weapon owner join.
See the [Custom match checklist](../CUSTOM_MATCH_CAPTURE.md).
