# Weapon ammunition in saved replays

**Status:** decoded (native, build-gated) · **Build:** `Y11S4_Alpha05`, game code
`10050079` · **Source:** saved `.rec` files only · **Updated:** 2026-12-13.

The saved stream carries a per-weapon magazine-style counter. One recorded
decrement is one shot; an upward jump is a reload or a pickup. Around an
elimination, the credited killer's own weapon usually shows a decrement. The
counter's field name (magazine vs. loaded magazine + chamber), the weapon
identity, and HUD agreement are **not** decoded. Weapon ownership is inferred
from prefix refs, not independently labeled.

This page separates **observed** replay values from **derived** series and
**inferred** ownership. Elapsed time is round-local seconds from the fitted
replay clock; it is separate from any feed clock label.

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

`research/native/weapon_ammo.py` decodes the `0xDE96CA77` property records and
also accepts ammo-packet occurrences with the same marker and timestamp shape.
Per round it emits, for each weapon:

- `entity` (F0-prefix id), `owner` (player name or `null`), `ownerBasis`
  (`"prefix-ref inferred"` or `null`), `ownerRefDistance`;
- `samples` `[{t, tick, value, timeBasis}]`, where `timeBasis` is
  `"group_tick"` (same snapshot-timer join as HP) or `"clock_anchor"`;
- `shots` (decrements with `rounds`) and `reloads` (upward jumps, labelled
  "reload or pickup").

For each feed kill it derives: rounds fired by the killer in the 3 s before the
kill, magazine at the kill, whether the killer reloaded within 5 s after, the
victim's magazine at death, and whether the victim was likely mid-reload. A low
magazine plus an upward jump within 2.5 s after death is reported as a likely
reload; anything without a resolved owner or timed sample stays `null` with a
reason. Nothing is inferred from the feed clock alone.

### Timing

An ammo observation uses the same timer-group / snapshot-tick join as HP
(`group_tick`). Outside a snapshot-matched group it uses the existing clock
anchors (`clock_anchor`). Observations that cannot be timed are dropped rather
than given a guessed time.

### Owner join (inferred)

Each player's prefix block (the block that carries the profile UUID) enumerates
persistent entity refs. Those refs recur 20 or 27 bytes before that player's
weapon-init blocks (`5F 85 CC 85`; weapon entity at `+9` for the `0x1A` variant
and `+16` for the `0x22` variant). A ref that appears in exactly one player's
prefix block and within 64 bytes of a weapon init names that weapon's owner.
The naive "weapon-init order = roster order" pairing is **wrong** on this build
and is not used. The join is inferred; it is not checked against independent
labels.

## Coverage on the 2026-12-12 corpus

Standard rounds only (55 rounds; the respawn round and the unreadable round are
excluded), using the same packet-bracketed / feed-clock kill times as the
probe:

| Measure | Result |
|---|---|
| Kills | 408 |
| Kills with a resolved killer weapon | **351 / 408 = 86.0%** |
| Killer's own weapon drops in `[-3, +0.5]` s | **303 / 351 = 86.3%** of known; 303 / 408 = 74.3% of all kills |
| Timed weapon entities with an inferred owner | 979 / 1175 = 83.3% |

These reproduce the original probe (87.5% known, 86.0% hit) within the expected
differences from requiring a timed sample and from the owner-join variants. The
non-standard respawn round is not counted: its kills map to non-elapsed feed
labels on this build.

## Where it is used

- **Native payload.** A `native/1` round may include `ammo: {weapons, kills,
  coverage}`. `native_tracks/15` adds it; older caches need a fresh decode.
- **Aim.** Engagement actors for the followed player and the enemy may include
  `ammo: {entity, ownerBasis, samples: [[t, value]], shots, reloads}` clipped to
  the encounter. The Aim charts draw shot and reload markers and the fight
  brief shows the last recorded value. This is the recorded counter, not a
  per-bullet shot log.
- **Live Review.** Each team death may carry `ammo`: the deaths panel shows
  "Killer fired N rounds in 3 s · M left" or "You had M rounds left · not
  reloading", with an inferred-owner tooltip.
- **Coaching.** `low_ammo_death` fires only when the victim's counter and
  inferred owner are both present and the magazine is ≤ 3 (with an optional
  likely-reload flag). Unknown owners produce no finding.

## What is not established

- **Field name and scale.** "Magazine", "loaded magazine + chamber" and
  "reserve" are not fully separable; the hash labels are inconsistent on reload
  packets and the first value can be off by the chambered round.
- **Which weapon.** No weapon name/id mapping is decoded; only entity ids.
- **Complete shot timing.** Packets can aggregate several rounds, so the
  counter is not a per-bullet event log. A decrement in the window is evidence
  of fired rounds, not of a hit or of aim at a specific target.
- **HUD agreement and owner join.** No synchronized HUD footage was used; the
  owner join is inferred and 14–17% of weapons/kills are uncovered.
- **Respawn-mode clock.** The non-standard respawn round's feed clocks do not
  map to elapsed time here, so its ammo summary is not reported.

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

One player, fixed loadout with a known magazine size, in a Custom round: fire
exactly N rounds into a wall, pause, reload, repeat; then kill a bot or second
account with a known weapon. Annotate the wall-fire times, the reload times and
the kill, with the HUD ammo count visible. That single capture would confirm the
per-shot decrement, the magazine size, the reload jump, the field name and that
the killer's weapon is the one that drops at the kill. See the
[Custom match checklist](../CUSTOM_MATCH_CAPTURE.md).
