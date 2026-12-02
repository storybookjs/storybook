"""Which runs read each repo-wide docs page, per case and workflow.

Reads the story-load-reasons current-runs.json (650 runs: pin droppy-70pc, provider anthropic, no harness
error) and writes:
  reads-per-run.jsonl   one record per run: the pages its get-documentation calls fetched successfully
  reads-by-case.json    per page: the cases whose docs listing carries it, and reads out of runs per workflow
  reads-by-workflow.json per page and workflow: reads and runs pooled over the cases that carry the page

A page counts as read when get-documentation returned it. A fetch of a page the case does not serve
returns a not-found error (the do-dont case guessed choosing-components--docs 8 times) and is not a read.
A case carries a page when any of its runs' list-all-documentation output lists that page id.
"""
import collections, json, os

OUT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RUNS = json.load(open(os.path.join(OUT, '..', 'story-load-reasons', 'current-runs.json')))
PAGES = {
    'accessibility-guidelines--docs': 'a11y',
    'brand-guidelines--docs': 'brand',
    'choosing-components--docs': 'component-choice',
}
WORKFLOWS = ['701', '702', '703', '704', '706']


def tool_events(path):
    """Every tool call in a raw Claude Code transcript, with its result text and error flag."""
    by_id = {}
    for line in open(path):
        try:
            o = json.loads(line)
        except Exception:
            continue
        m = o.get('message')
        if not isinstance(m, dict) or not isinstance(m.get('content'), list):
            continue
        for b in m['content']:
            if not isinstance(b, dict):
                continue
            if b.get('type') == 'tool_use':
                by_id[b['id']] = {'name': b['name'].split('__')[-1], 'input': b.get('input') or {}, 'result': '', 'error': False}
            elif b.get('type') == 'tool_result' and b.get('tool_use_id') in by_id:
                c = b.get('content')
                text = '\n'.join(x.get('text', '') for x in c if isinstance(x, dict)) if isinstance(c, list) else str(c or '')
                by_id[b['tool_use_id']].update(result=text, error=bool(b.get('is_error')))
    return list(by_id.values())


per_run, carries = [], collections.defaultdict(set)
for r in RUNS:
    case = r['experiment'].replace('agentic-ref-cc-', '').replace('-opus-high', '')
    workflow = r['evalName'][:3]
    read, fetched = set(), []
    for e in tool_events(os.path.join(r['runDir'], 'transcript-raw.jsonl')):
        if e['name'] == 'list-all-documentation':
            for page_id, page in PAGES.items():
                if '(%s)' % page_id in e['result']:
                    carries[page].add(case)
        elif e['name'] == 'get-documentation' and e['input'].get('id') in PAGES:
            ok = not e['error'] and e['result'].lstrip().startswith('#')
            fetched.append({'page': PAGES[e['input']['id']], 'ok': ok})
            if ok:
                read.add(PAGES[e['input']['id']])
    per_run.append({'case': case, 'workflow': workflow, 'run': r['run'], 'read': sorted(read), 'fetches': fetched})

with open(os.path.join(OUT, 'reads-per-run.jsonl'), 'w') as f:
    for rec in per_run:
        f.write(json.dumps(rec) + '\n')

runs_n, reads_n = collections.Counter(), collections.Counter()
for rec in per_run:
    runs_n[(rec['case'], rec['workflow'])] += 1
    for page in rec['read']:
        reads_n[(rec['case'], rec['workflow'], page)] += 1

summary = {}
for page_id, page in PAGES.items():
    cases = sorted(carries[page])
    summary[page] = {
        'page_id': page_id,
        'cases': cases,
        'workflows': WORKFLOWS,
        'reads': {case: {w: reads_n[(case, w, page)] for w in WORKFLOWS} for case in cases},
        'runs': {case: {w: runs_n[(case, w)] for w in WORKFLOWS} for case in cases},
    }
    stray = sorted({rec['case'] for rec in per_run if page in rec['read'] and rec['case'] not in cases})
    assert not stray, (page, stray)
json.dump(summary, open(os.path.join(OUT, 'reads-by-case.json'), 'w'), indent=1)

pooled = {}
for page, s in summary.items():
    pooled[page] = {'page_id': s['page_id'], 'cases': len(s['cases']), 'workflows': {}}
    for w in WORKFLOWS:
        reads = sum(s['reads'][case][w] for case in s['cases'])
        runs = sum(s['runs'][case][w] for case in s['cases'])
        pooled[page]['workflows'][w] = {'reads': reads, 'runs': runs, 'share': reads / runs}
json.dump(pooled, open(os.path.join(OUT, 'reads-by-workflow.json'), 'w'), indent=1)

for page, s in summary.items():
    print('== %s (%s): %d cases carry it' % (page, s['page_id'], len(s['cases'])))
    for case in s['cases']:
        print('  %-16s' % case, ' '.join('%s %2d/%d' % (w, s['reads'][case][w], s['runs'][case][w]) for w in WORKFLOWS))
    print('  %-16s' % 'pooled', ' '.join('%s %2d/%d' % (w, pooled[page]['workflows'][w]['reads'], pooled[page]['workflows'][w]['runs']) for w in WORKFLOWS))
