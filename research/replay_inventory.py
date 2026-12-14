"""Read-only Y11S4 inventory. Run python -m research.replay_inventory [file or root]."""
from collections import Counter, defaultdict
from datetime import datetime, timezone
import json
import math
from pathlib import Path
from statistics import median
import struct
import subprocess
import sys

import app_paths
from research.native import extract


def inspect_header(path):
    fields = defaultdict(list)
    with path.open("rb") as f:
        def number(fmt):
            return struct.unpack(fmt, f.read(struct.calcsize(fmt)))[0]

        def token():
            size = number("<Q")
            if size > 65536:
                raise ValueError("token")
            value = f.read(size)
            if len(value) != size:
                raise ValueError("short token")
            return value.decode()

        if f.read(8) != b"dissect\0":
            raise ValueError("signature")
        # Fixed offset observed on build 10050079 only.
        f.seek(35)
        count = number("<Q")
        if count > 4096:
            raise ValueError("field count")
        for _ in range(count):
            key = token()
            fields[key].append(token())
        if fields.get("code") != ["10050079"]:
            raise ValueError("unsupported build")
        f.read(8)
        n = number("<I")
        if not 1 < n <= 2_000_000:
            raise ValueError("row count")
        times = []
        for i, (tick, t) in enumerate(struct.iter_unpack("<Id", f.read(n * 12))):
            if tick != i or not math.isfinite(t) or (times and times[-1] >= t):
                raise ValueError("row order")
            times.append(t)
        if len(times) != n or times[0] != 0:
            raise ValueError("table bounds")
    return fields, times


def main(root):
    files = [root] if root.is_file() else list(root.rglob("*.rec"))
    files.sort(key=lambda p: p.stat().st_mtime, reverse=True)
    counts = Counter(files=len(files), folders=len({p.parent for p in files}))
    keys, present, events, results, builds = (Counter() for _ in range(5))
    distinct = defaultdict(set)
    errors, residuals = [], defaultdict(list)
    offsets, ids = Counter(), defaultdict(set)
    for index, path in enumerate(files):
        try:
            fields, times = inspect_header(path)
            keys.update(fields.keys())
            for key in ("gmsetting", "matchresult", "maxnbplayersperteam"):
                distinct[key].update(fields.get(key, []))
            counts["rows"] += len(times)
            start = int(fields["starttime"][0])
            duration = (int(fields["endtime"][0]) - start) / 1000
            errors.append(abs(duration - times[-1]))
            wall = datetime.strptime(fields["datetime"][0], "%Y-%m-%d-%H-%M-%S")
            offsets[round((start / 1000 - wall.replace(tzinfo=timezone.utc).timestamp()) / 60)] += 1
            ids[fields["id"][0]].add(path.parent)
            builds[fields["code"][0]] += 1
            raw = json.loads(subprocess.check_output(
                [app_paths.parser_path(), path], timeout=60, stderr=subprocess.DEVNULL))
            teams = raw["teams"]
            winners = [i for i, t in enumerate(teams) if t.get("won")]
            gains = [i for i, t in enumerate(teams) if t["score"] > t["startingScore"]]
            counts["bothWon"] += len(winners) == 2
            counts["oneGain"] += len(gains) == 1
            counts["winnerAgreement"] += len(gains) == 1 and gains == winners
            for group in ("players", "teams", "stats", "matchFeedback", "round"):
                rows = [raw] if group == "round" else raw.get(group) or []
                counts[group] += len(rows)
                for row in rows:
                    for k, v in row.items():
                        label = group + "." + k
                        present[label] += v not in (None, "", [])
                        if k in ("additionalTags", "playlistCategory", "roundsPerMatch",
                                 "roundsPerMatchOvertime", "roleName", "alliance", "winCondition"):
                            distinct[label].add(v)
                    if group == "matchFeedback":
                        events[row["type"]["name"]] += 1
                    if group == "players" and row.get("spawn"):
                        counts["spawn." + str(teams[row["teamIndex"]].get("role"))] += 1
                    if group == "stats":
                        counts["positiveAssists"] += (row.get("assists") or 0) > 0
                        counts["positiveScore"] += (row.get("score") or 0) > 0
            results[str((fields.get("matchresult"), gains))] += 1
            stream = extract.load_stream(path)
            frames = extract.find_frames(stream)
            anchors = extract.parse_anchors(stream)
            counts["frames"] += len(frames)
            counts["indexedFrames"] += sum(t < len(times) for _, t, _ in frames)
            counts["anchors"] += len(anchors)
            counts["indexedAnchors"] += sum(t < len(times) for _, t, _ in anchors)
            mode = raw["matchType"]["name"]
            for (_, a, x), (_, b, y) in zip(anchors, anchors[1:]):
                if a < b < len(times) and x - y == 1:
                    residuals[mode].append(abs(times[b] - times[a] - 1))
            if index == 0:
                print("Newest", raw["map"]["name"], len(times), duration, times[-1],
                      len(frames), frames[-1][1] if frames else None, len(anchors),
                      len(stream), len(stream) - extract.frame_end(stream, frames) if frames else None)
        except (ValueError, KeyError, IndexError, struct.error, OSError, subprocess.SubprocessError) as exc:
            counts["failure." + type(exc).__name__] += 1
    print("offset minutes", offsets, "folders per ID", Counter(map(len, ids.values())))
    print(counts, builds, keys, present, events, results, sep="\n")
    print({k: len(v) for k, v in distinct.items()})
    for group, values in {"duration": errors, **residuals}.items():
        if values:
            print(group, len(values), median(values), sorted(values)[int(.95 * len(values))], max(values))


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else app_paths.resolve_replay_root()[0])
