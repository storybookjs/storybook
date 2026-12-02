"""SVG heatmaps: how many of the 10 runs per case and workflow read a repo-wide docs page.

Reads reads-by-case.json and writes charts/<page>-reads.svg, one per page, rows for the cases that carry
the page and columns for the five workflows. Plain SVG with live text and no caption; a single blue ramp
(light to dark) carries the count, with 0 drawn as a neutral cell, and every cell is labelled.
"""
import json, os
from xml.sax.saxutils import escape

OUT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INK, MUTED, GRID, ZERO = '#1f1f1e', '#5c5b56', '#e4e3df', '#f0efeb'
LIGHT, DARK = (0xd9, 0xe8, 0xf5), (0x08, 0x4a, 0x7c)   # ramp ends, around the #0072B2 series blue
FONT = "Inter, 'Helvetica Neue', Arial, sans-serif"
WORKFLOW_LABELS = {'701': 'New UI', '702': 'Rework UI', '703': 'Fix a bug', '704': 'Fix accessibility', '706': 'New UI, scheduling'}
TITLES = {
    'a11y': 'Runs that read the accessibility guidelines page',
    'brand': 'Runs that read the brand guidelines page',
    'component-choice': 'Runs that read the choosing-components page',
}
LABEL_W, CELL_W, CELL_H, GAP, LEFT, TOP = 170, 108, 36, 3, 40, 150


def shade(n, total):
    if n == 0:
        return ZERO
    t = (n - 1) / max(total - 1, 1)
    return '#%02x%02x%02x' % tuple(round(a + (b - a) * t) for a, b in zip(LIGHT, DARK))


def heatmap(page, data):
    cases, workflows = data['cases'], data['workflows']
    W = LEFT + LABEL_W + CELL_W * len(workflows) + 40
    H = TOP + CELL_H * len(cases) + 36
    title = TITLES[page]
    desc = '%s, out of 10 runs per case and workflow. ' % title + '; '.join(
        '%s: %s' % (case, ', '.join('%s %d' % (w, data['reads'][case][w]) for w in workflows)) for case in cases)
    out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d" font-family="%s" role="img">' % (W, H, W, H, FONT),
           '<title>%s</title>' % escape(title), '<desc>%s</desc>' % escape(desc),
           '<rect id="background" width="%d" height="%d" fill="#ffffff"/>' % (W, H),
           '<text id="title" x="%d" y="44" font-size="20" font-weight="600" fill="%s">%s</text>' % (LEFT, INK, escape(title)),
           '<g id="legend" font-size="12.5" fill="%s">' % INK,
           '<text x="%d" y="78">Runs out of 10</text>' % LEFT]
    lx = LEFT + 108
    for n in range(0, 11):
        out.append('<rect x="%d" y="67" width="22" height="14" rx="2" fill="%s" stroke="#ffffff" stroke-width="1"/>' % (lx + 22 * n, shade(n, 10)))
    out.append('<text x="%d" y="78" text-anchor="end" fill="%s">0</text>' % (lx - 6, MUTED))
    out.append('<text x="%d" y="78" fill="%s">10</text>' % (lx + 22 * 11 + 6, MUTED))
    out.append('</g>')
    out.append('<g id="columns" font-size="13" fill="%s" text-anchor="middle">' % INK)
    for j, w in enumerate(workflows):
        cx = LEFT + LABEL_W + CELL_W * j + CELL_W / 2
        out.append('<text x="%.1f" y="%d" font-weight="600">%s</text>' % (cx, TOP - 28, w))
        out.append('<text x="%.1f" y="%d" font-size="12" fill="%s">%s</text>' % (cx, TOP - 11, MUTED, escape(WORKFLOW_LABELS[w])))
    out.append('</g>')
    for i, case in enumerate(cases):
        y = TOP + CELL_H * i
        out.append('<g id="row-%s">' % case)
        out.append('<text x="%d" y="%.1f" font-size="13.5" fill="%s">%s</text>' % (LEFT, y + CELL_H / 2 + 4.5, INK, escape(case)))
        for j, w in enumerate(workflows):
            n, total = data['reads'][case][w], data['runs'][case][w]
            x = LEFT + LABEL_W + CELL_W * j
            fill = shade(n, total)
            ink = '#ffffff' if n >= 6 else (MUTED if n == 0 else INK)
            out.append('<rect id="cell-%s-%s" x="%d" y="%d" width="%d" height="%d" rx="3" fill="%s" stroke="#ffffff" stroke-width="%d"><title>%s, %s %s: %d of %d runs</title></rect>' % (
                case, w, x, y, CELL_W, CELL_H, fill, GAP, case, w, WORKFLOW_LABELS[w], n, total))
            out.append('<text x="%.1f" y="%.1f" font-size="13" text-anchor="middle" fill="%s">%d/%d</text>' % (x + CELL_W / 2, y + CELL_H / 2 + 4.5, ink, n, total))
        out.append('</g>')
    out.append('</svg>')
    path = os.path.join(OUT, 'charts', '%s-reads.svg' % page)
    open(path, 'w').write('\n'.join(out) + '\n')
    print(path)


summary = json.load(open(os.path.join(OUT, 'reads-by-case.json')))
for page in ('a11y', 'brand', 'component-choice'):
    heatmap(page, summary[page])
