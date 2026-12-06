# Independent review 4

Team/opponent review met the 8/10 target. All other categories scored 7/10; visual clarity was provisional because the reviewer could not inspect current-build screenshots.

- Visual clarity: the spacing chart mixed elapsed time with the round countdown.
- Navigation: opening an event from Team Review selected the feed entry but could seek the native map to a different time.
- Map/playback: a fresh six-round Coastline decode mapped ten of ten players each round. Trails split at a ten-second gap, but held headings and out-of-range speed needed correction. The previous frame-based timing probe did not verify a canvas redraw.
- Coaching: an early plant before the checkpoint no longer gave a false slow verdict. Disconnected samples and late entry samples without earlier coverage could still trigger it.
- Team/opponent: same-site and same-side comparison covered rosters, picks, roles, spacing, openings and trade denominators.
- Evidence/trust: missing poses could inflate the visible count, and track resampling needed clearer wording.
- Accessibility/polish: clustered events were individually keyboard selectable, but count contrast and focus restoration failed the rubric.

Independent checks: 56 focused Python tests, 17 frontend tests, TypeScript checking, and fresh in-memory decodes of Coastline, Bank, Clubhouse and Lair. The score describes the reviewed build, before the subsequent fixes.
