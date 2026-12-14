"""Summarize replay_followup JSON lines, including timing tests using saved countdowns."""
from collections import Counter, defaultdict
import json
from pathlib import Path
from statistics import median, linear_regression
import sys

from research.native import extract


def phases(groups):
    """Detect timer discontinuities independently from the sparse anchor classifier."""
    out = []
    for row in groups:
        if out:
            prev = out[-1][-1]
            jump = (prev[1] - row[1]) / 1000
        if not out or abs(jump) > 1 or row[0] <= prev[0]:
            out.append([])
        out[-1].append(row)
    return out


def report(data):
    sizes = Counter()
    errors = defaultdict(list)
    for d in data:
        groups = phases(d['groups'])
        anchors = d['anchors']
        cohort = 'test' if d['split'] == 0 else 'development'
        mode = d['mode']
        if mode == '3':
            cohort += '.custom'
        elif mode == '13':
            cohort += '.type13'
        sizes[cohort] += 1
        for i, block in enumerate(groups):
            if len(block) < 30:
                continue
            # Estimate origin and linear baseline on the first third of each segment.
            split = len(block) // 3
            train, test = block[:split], block[split:]
            slope, intercept = linear_regression([r[0] for r in train], [-r[1]/1000 for r in train])
            sizes[cohort + '.segments'] += 1
            for col, key in [(2, 'table'), (3, 'snapshot')]:
                origin = median(r[col] + r[1]/1000 for r in train)
                errors[cohort + '.' + key].extend(abs(r[col] + r[1]/1000 - origin) for r in test)
            errors[cohort + '.linear'].extend(abs(slope*r[0] + intercept + r[1]/1000) for r in test)
        if mode in ('3', '13'):
            continue
        # Restrict to recognizable prep/action, excluding observed later discontinuities.
        if len(groups) < 2 or not 44000 <= groups[0][0][1] <= 45000 or not 179000 <= groups[1][0][1] <= 180000:
            sizes['unrecognized'] += 1
            continue
        reset = any(44000 <= b[0][1] <= 45000 and len(b) >= 30 for b in groups[2:])
        plant = any(k.startswith('DefuserPlantComplete.') and v for k, v in d['counts'].items())
        if d['counts']['parsed']:
            sizes[f'{cohort}.timer={reset}.feed={plant}'] += 1
            sizes[f'sparse={d["reset"] is not None}.feed={plant}'] += 1
        # Withhold every fifth sparse anchor, including post-reset rows, before fitting.
        train = [(j, t, s) for j, (t, s, _, _) in enumerate(anchors) if j % 5 != 2]
        if len(train) < 6:
            continue
        fit = extract.clock_fit(train)
        full = extract.clock_fit([(j, t, s) for j, (t, s, _, _) in enumerate(anchors)])
        by_phase = defaultdict(list)
        for j, (t, s, x, _) in enumerate(anchors):
            for phase, block, end in [('prep', groups[0], 45), ('action', groups[1], 225)]:
                if block[0][0] <= t <= block[-1][0]:
                    by_phase[phase].append((j, t, x, end-s))
        for phase, points in by_phase.items():
            offsets = [y-x for j, t, x, y in points if j % 5 != 2]
            test = [(t, x, y) for j, t, x, y in points if j % 5 == 2]
            if len(offsets) < 3 or not test:
                continue
            label = cohort + '.' + phase
            sizes[label] += 1
            end = 45 if phase == 'prep' else 225
            dense = groups[0 if phase == 'prep' else 1]
            # Clock changes store floor(remaining); a displayed value can be nearly 1 s old.
            # Train a single origin on early dense groups and measure against later groups.
            early = dense[:len(dense)//3]
            late = dense[len(dense)//3:]
            shift = median(end - r[1]/1000 - r[2] for r in early)
            errors[label + '.labelVsMs'].append(abs(median(offsets)-shift))
            errors[label + '.fullFitVsMs'].extend(abs(full['a']*t + full['b'] - (end-ms/1000))
                                                    for t, ms, _, _ in late)
            errors[label + '.tableVsMs'].extend(abs(x + shift - (end-ms/1000))
                                                  for _, ms, x, _ in late)
            offset = median(offsets)
            current = [abs(fit['a']*t + fit['b'] - y) for t, x, y in test]
            table = [abs(x + offset - y) for t, x, y in test]
            errors[label + '.fit'].extend(current)
            errors[label + '.table'].extend(table)
            sizes[label + '.improvedMedian'] += median(table) < median(current)
            # Control for the benefit of fitting separate phases.
            training = [(t, y) for j, t, x, y in points if j % 5 != 2]
            slope, intercept = linear_regression(*zip(*training))
            errors[label + '.phaseLinear'].extend(abs(slope*t+intercept-y) for t, x, y in test)
    counts = Counter()
    for d in data:
        counts.update(d['counts'])
        errors['packetDifference'].extend(d.get('packetDifferences', []))
    print({k:v for k,v in counts.items() if not k.startswith(('tag.', 'type.'))})
    for prefix in ('tag.', 'type.'):
        rows = Counter({k:v for k,v in counts.items() if k.startswith(prefix)})
        print(prefix, len(rows), sum(rows.values()), rows.most_common(12))
    print(sizes)
    for key, rows in sorted(errors.items()):
        if not rows:
            continue
        print(key, len(rows), *(round(x*1000, 2) for x in (median(rows), sorted(rows)[int(.95*len(rows))], max(rows))))


if __name__ == '__main__':
    path = Path(sys.argv[1])
    with path.open('rb') as f:
        encoding = 'utf-16' if f.read(2) in (b'\xff\xfe', b'\xfe\xff') else 'utf-8-sig'
    with path.open(encoding=encoding) as f:
        report([json.loads(line) for line in f])
