"""SVG grouped bars: the share of runs that read each repo-wide docs page, per workflow.

Reads reads-by-workflow.json, where each page's reads are pooled over the cases that carry it, and
writes charts/reads-by-workflow.svg. Three series in Okabe-Ito blue, orange and green (validated with
the dataviz palette checker: worst adjacent CVD dE 11.4); every bar carries its percentage.
"""
import json, os
from xml.sax.saxutils import escape

OUT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INK, MUTED, GRID, AXIS = '#1f1f1e', '#5c5b56', '#e4e3df', '#b9b8b2'
FONT = "Inter, 'Helvetica Neue', Arial, sans-serif"
SERIES = [('a11y', 'Accessibility guidelines', '#0072B2'), ('brand', 'Brand guidelines', '#E69F00'), ('component-choice', 'Choosing components', '#009E73')]
WORKFLOW_LABELS = {'701': 'New UI', '702': 'Rework UI', '703': 'Fix a bug', '704': 'Fix accessibility', '706': 'New UI, scheduling'}
W, H, X0, X1, Y0, Y1, BAR, GAP = 880, 520, 90, 840, 180, 440, 34, 4

data = json.load(open(os.path.join(OUT, 'reads-by-workflow.json')))
workflows = list(next(iter(data.values()))['workflows'])
group_w = (X1 - X0) / len(workflows)
title = 'Share of runs that read each general docs page, by workflow'
out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d" font-family="%s" role="img">' % (W, H, W, H, FONT),
       '<title>%s</title>' % escape(title),
       '<desc>%s</desc>' % escape('Reads pooled over the cases that carry each page. ' + '; '.join(
           '%s: %s' % (lab, ', '.join('%s %d of %d' % (w, data[k]['workflows'][w]['reads'], data[k]['workflows'][w]['runs']) for w in workflows)) for k, lab, _ in SERIES)),
       '<rect id="background" width="%d" height="%d" fill="#ffffff"/>' % (W, H),
       '<text id="title" x="40" y="44" font-size="20" font-weight="600" fill="%s">%s</text>' % (INK, escape(title)),
       '<g id="legend" font-size="13" fill="%s">' % INK]
for i, (k, lab, color) in enumerate(SERIES):
    text = '%s (%d cases, %d runs per workflow)' % (lab, data[k]['cases'], data[k]['workflows'][workflows[0]]['runs'])
    ly = 67 + 21 * i
    out.append('<rect x="40" y="%d" width="11" height="11" rx="2" fill="%s"/>' % (ly, color))
    out.append('<text x="57" y="%d">%s</text>' % (ly + 10, escape(text)))
out.append('</g>')
out.append('<g id="grid" stroke="%s" stroke-width="1">' % GRID)
for t in (25, 50, 75, 100):
    y = Y1 - (Y1 - Y0) * t / 100
    out.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f"/>' % (X0, y, X1, y))
out.append('</g>')
out.append('<line id="baseline" x1="%d" y1="%d" x2="%d" y2="%d" stroke="%s" stroke-width="1"/>' % (X0, Y1, X1, Y1, AXIS))
out.append('<g id="y-ticks" font-size="12.5" fill="%s" text-anchor="end">' % MUTED)
for t in (0, 25, 50, 75, 100):
    out.append('<text x="%d" y="%.1f">%d%%</text>' % (X0 - 10, Y1 - (Y1 - Y0) * t / 100 + 4.5, t))
out.append('</g>')
for i, w in enumerate(workflows):
    gx = X0 + group_w * i
    cx = gx + group_w / 2
    out.append('<g id="group-%s">' % w)
    out.append('<text x="%.1f" y="%d" font-size="13" font-weight="600" fill="%s" text-anchor="middle">%s</text>' % (cx, Y1 + 22, INK, w))
    out.append('<text x="%.1f" y="%d" font-size="12" fill="%s" text-anchor="middle">%s</text>' % (cx, Y1 + 40, MUTED, escape(WORKFLOW_LABELS[w])))
    x = cx - (BAR * len(SERIES) + GAP * (len(SERIES) - 1)) / 2
    for k, lab, color in SERIES:
        d = data[k]['workflows'][w]
        pct = 100 * d['share']
        h = (Y1 - Y0) * pct / 100
        y = Y1 - h
        r = min(4, h / 2)
        if h > 0:
            # Rounded top corners only, anchored to the baseline.
            path = 'M%.1f,%d V%.1f a%.1f,%.1f 0 0 1 %.1f,-%.1f h%.1f a%.1f,%.1f 0 0 1 %.1f,%.1f V%d Z' % (x, Y1, y + r, r, r, r, r, BAR - 2 * r, r, r, r, r, Y1)
            out.append('<path id="bar-%s-%s" d="%s" fill="%s"><title>%s, %s %s: %d of %d runs (%.0f%%)</title></path>' % (w, k, path, color, lab, w, WORKFLOW_LABELS[w], d['reads'], d['runs'], pct))
        out.append('<text x="%.1f" y="%.1f" font-size="12" fill="%s" text-anchor="middle">%d%%</text>' % (x + BAR / 2, y - 6, INK, round(pct)))
        x += BAR + GAP
    out.append('</g>')
out.append('</svg>')
path = os.path.join(OUT, 'charts', 'reads-by-workflow.svg')
open(path, 'w').write('\n'.join(out) + '\n')
print(path)
