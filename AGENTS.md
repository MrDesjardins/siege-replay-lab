# Siege Replay Lab — project instructions

## Keep the documentation current as you work

- Start with [the docs index](docs/README.md) and [current status](docs/STATUS.md). Keep project Markdown under `docs/`; the root README and this file are entry points. Put historical plans in `docs/archive/` with a pointer to their replacement. Keep research scripts in `research/` and their write-ups in `docs/research/` or the relevant topic page.
- Update the relevant docs as part of every change that affects behavior, an API, a workflow, or what we know. Reconcile the active priorities with the implementation before handoff: mark what landed, cite how it was checked, and name what is still pending. Remove duplicate or stale instructions and fix links when moving files.
- Record consequential choices in [Decisions](docs/DECISIONS.md): date, rationale, and what would change the decision. Record unresolved bugs and limitations in [Known issues](docs/KNOWN_ISSUES.md): expected vs. observed behavior, repro or source, impact, and next check. When resolved, record the fix and verification in the relevant doc and close the active entry.
- Put discoveries (including failed probes) in the relevant research page. Include game build, source/fixture, method, sample size or coverage, and what the result does and does not establish. Clearly distinguish implemented, automated-tested, observed on saved matches, and verified against independently labeled in-game footage. Keep [the Custom match checklist](docs/CUSTOM_MATCH_CAPTURE.md) current as captures are requested or checked.
- Before handoff, check touched local Markdown links and document the verification actually run. Keep raw `.rec` files, footage, private notes, and derived local captures out of Git; use ignored `out/` for local artifacts. Exception: commit saved map re-fits in `research/map3d/candidates/` (geometry, stairs, audits; not build logs), and compressed match positions in `research/map3d/tracks/`. Never delete either.

## Replay evidence rules

- Work from saved replays, supplied footage, and annotations. Keep these sources distinct. Never infer live process state. Hold unsupported fields as unknown and keep gaps visible rather than fabricating positions or timing.
- Preserve elapsed round time separately from feed clock labels. Separate observed values, derived estimates, and hypotheses. Static floor plans do not establish dynamic geometry or what a player saw.
- For code changes, run the relevant checks from the repo root: `python -m unittest discover`, `npm.cmd --prefix ui test`, or `npm.cmd --prefix ui run build`. Note skips, missing local assets, and live checks not performed.
