# Room names and bomb spots

Status: **implemented, automated-tested and seen in the running app on one saved Coastline match**, plus isolated 3D renders of House and Bank. Not checked against in-game footage.

Room names are printed on the floor of 25 of the 27 maps: the vector and official-sheet replay maps, the vector Plan reference, top-down tracks, and every 3D view (3D & Aim, Aim encounters, Team Recap and its exported reel, Custom inspection, blueprint detail models). The round's two bomb spots are marked when the decoded site matches a listed one; an unknown or unmatched site marks none. Nighthaven keeps [its own printed markers](map-detail/nighthaven.md#bomb-site-symbols-2026-12-14).

## Source and credit

[RainbowReplays' map pages](https://rainbowreplays.com/maps/), fetched 2026-12-14. Each page holds one drawing per floor, in metres, with room names, bomb spots and walls. Its [terms](https://rainbowreplays.com/terms/#map-images) allow reuse with credit and a link, and no sale of the images on their own. So:

- Pages and images stay in ignored `out/rainbowreplays/`. The repo holds only derived positions: [`room_labels.json`](../../research/map3d/rooms/room_labels.json) (with fit quality) and the generated `ui/src/lib/roomLabelData.ts`.
- **Room names: RainbowReplays** is linked in each view that prints them, and written into downloaded SVGs and the recap reel. Keep it when adding a view.

This is a third-party reference, not replay evidence. Its game build is not stated.

## Corrected names

Two tables in [`room_labels.py`](../../research/map3d/room_labels.py), `RENAMED` and `CALLOUTS`, change the printed names, so regenerating keeps them. The JSON record keeps the source name. In order of trust (2026-12-14):

1. **The player's callouts.** Coastline 2F: Corridor 2 is **Luggage**, Takeaway Bar **Aqua**, Private Lounge **Theater**, Deck Entrance **Guitar**, Backstage Lounge **VIP**, Private Bedroom **Penthouse**.
2. **The game's site name** for a room that holds a bomb, as decoded from saved replays, or from the source's own site list where no replay covers it. Examples: Villa Plane is **Aviator Room**, Outback Cowboy Room is **Red Bedroom**. Favela's Pink Apartment had no name at its bombs, so it is printed midway between them.
3. **Community callouts everywhere else**, at the player's request: [r6calls.com](https://www.r6calls.com/)'s word for the same room, 408 names. Examples: Calypso Bar Stairs is **Green Stairs**, Border 2F Main Hallway is **Red Hallway**.
4. **Spelling, or [r6maps](https://github.com/capajon/r6maps)** (MIT) where it agrees, for rooms step 3 leaves out. Stadium Bravo's "Not Sure" is not printed.

r6calls was aligned to our sheets by its bomb spots, and each pairing was read through by distance and meaning. It states no reuse terms, so only its words for rooms are used: every position is still RainbowReplays'. Where neighbouring labels end up with one name, such as both ends of a staircase, only the largest is printed.

**Less certain:** the alignment is loose on Border, House and Clubhouse (median bomb error 27 to 40 px). r6calls and r6maps swap Press A and Press B on Plane. Rooms with no callout nearby keep the source name, such as most of Lair's basement.

Sites decoded from replays recorded in another game language (Chinese, on Fortress and Nighthaven) match no listed site, so their bombs are not marked.

## Method

[`room_labels.py`](../../research/map3d/room_labels.py) fits each site floor's walls to our walls (rotation, scale and shift per map, then a small refinement per floor) and converts every label to official-sheet pixels. Small names that appear only in the site's images were read with Windows OCR ([`ocr_labels.ps1`](../../research/map3d/ocr_labels.ps1)) and placed from the labels both share. Storing sheet pixels means labels follow the art on unregistered maps and survive a refit.

```powershell
python research/map3d/room_labels.py --fetch          # pages and images into out/rainbowreplays
python research/map3d/room_labels.py --prepare-ocr    # then run ocr_labels.ps1 on the result
python research/map3d/room_labels.py --write          # all maps; needs numpy and scipy
```

## Coverage and fit

- Median distance between matched walls is typically 0.1 to 0.3 m. Fits were also inspected by eye as overlays on all 25 maps, and labels fell in the right rooms.
- Weakest by number: Plane (agreement 0.16 to 0.42, cluttered traced walls), Fortress, Tower 1F and the top Kanal floor.
- The source has no Close Quarter or Hereford page. Tower's Basement and Roof have no plan here. Two Clubhouse tunnel names fall outside our sheet. Calypso 1F "Poker Vent" could not be read.
- In 2D, names are at least 9 px on screen. One that would print over a larger name waits until the viewer zooms in.

## What it says about our walls

Comparison only. **No published geometry or registration was changed.**

| Map | Our m/px | Source m/px | | Map | Our m/px | Source m/px |
|---|---|---|---|---|---|---|
| bank | 0.0849 | 0.0820 | | kanal | 0.1543 | 0.1624 |
| calypso | 0.1261 | 0.1283 | | lair | 0.2100 | 0.2014 |
| chalet | 0.0612 | 0.0614 | | **nighthaven** | **0.190** | **0.139** |
| clubhouse | 0.0635 | 0.0667 | | oregon | 0.0855 | 0.0883 |
| coastline | 0.0799 | 0.0811 | | outback | 0.0983 | 0.1017 |
| consulate | 0.1472 | 0.1554 | | villa | 0.1720 | 0.1542 |
| kafe | 0.1674 | 0.1815 | | | | |

- **Nighthaven** was the outlier. **Resolved 2026-12-16:** the [camera re-fit](MAP3D.md#second-pass-roofs-printed-doors-and-two-more-maps-2026-12-16-evening) gives 0.136, within 2% of this source. The table's *our* column predates the camera fits; the current published scales agree with the source within about 3% on the fitted maps.
- Before that, the [hatch cue](MAP_SVG_PLAN.md#scale-audit-phase-0) also reads lower than our fit (0.145). A saved-track check of both scales on Nighthaven, Coastline and Villa was **inconclusive**: it preferred a 1.3 to 1.5 times change even on Coastline, where the scales agree, and its Nighthaven fit degenerated on two floors.
- **Unregistered maps** get a second scale estimate: Border 0.0624, Emerald Plains 0.0570, Favela 0.0537, Fortress 0.259, House 0.0591, Plane 0.206, Skyscraper 0.0771, Stadium Bravo 0.1247, Theme Park 0.1018, Tower 0.0865, Yacht 0.1494. Most agree with the hatch estimate; Stadium Bravo does not (0.1561). The app still shows the hatch estimate.
- **Lower floors usually fit at a slightly larger scale than upper ones** (Oregon 0.0905, 0.0884, 0.0864), as expected if the sheets are perspective renders. One transform per map therefore leaves some error on each floor.
- **Stadium Alpha and Bravo 1F and 2F look swapped** (still open). **Kanal's floor names were one too low** and were renamed on 2026-12-17: [evidence](MAP3D.md#kanal-floor-names-2026-12-17). See [Known issues](../KNOWN_ISSUES.md#stadium-floor-names-and-stacking-look-wrong).

## Checks

- `ui/scripts/test-room-labels.mjs` (8 tests): all 50 English site names decoded from saved replays mark two bombs and print the game's name beside each, no placeholder or misspelling is printed, the Coastline corrections, the roof picture and floor fallback, coverage of all 27 maps, labels inside their sheet, a Nighthaven label against the printed marker, no overlapping names, and site matching by order and spelling.
- Headless Edge, dark theme, saved Coastline match: vector, registered sheet, sheet, 3D & Aim, Team Recap, Aim 3D encounter and top-down tracks, with no page errors. The Plan reference was opened on 2F and Roof. Not opened: Custom inspection, an exported reel and phone widths.
