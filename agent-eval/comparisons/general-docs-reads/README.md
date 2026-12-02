# General docs page reads

How often the agent read each repo-wide docs page, per case and workflow, in the current-generation
agentic-reference runs (650 runs: pin `droppy-70pc`, provider `anthropic`, no harness error; the run list
is `../story-load-reasons/current-runs.json`). Ten runs per case and workflow.

A page counts as read when a `get-documentation` call returned it. A case carries a page when its
`list-all-documentation` output lists the page id; each chart leaves out the cases that do not carry its
page. The `do-dont` case fetched `choosing-components--docs` in 8 of its 10 workflow-702 runs without
having it; every one of those calls returned "not found" and none counts as a read.

- **Workflows:** `701` new UI, `702` rework UI, `703` fix a bug, `704` fix accessibility, `706` new UI with scheduling.
- **Pages:** `accessibility-guidelines--docs` (4 cases), `brand-guidelines--docs` (10 cases), `choosing-components--docs` (5 cases). The `empty` and `stories-full` cases serve only the component browser page; `control-none` has no MCP.

## Pooled over the cases that carry each page

Reads out of runs per workflow; the share is what `charts/reads-by-workflow.svg` plots.

| Page | 701 | 702 | 703 | 704 | 706 |
| --- | --- | --- | --- | --- | --- |
| Accessibility guidelines (4 cases) | 3/40 | 1/40 | 3/40 | 40/40 | 15/40 |
| Brand guidelines (10 cases) | 100/100 | 36/100 | 0/100 | 0/100 | 6/100 |
| Choosing components (5 cases) | 50/50 | 50/50 | 4/50 | 1/50 | 48/50 |

## Accessibility guidelines

| Case | 701 | 702 | 703 | 704 | 706 |
| --- | --- | --- | --- | --- | --- |
| docs-full | 0 | 0 | 1 | 10 | 4 |
| full | 1 | 0 | 0 | 10 | 7 |
| purge-docgen | 1 | 0 | 2 | 10 | 3 |
| purge-jsdoc | 1 | 1 | 0 | 10 | 1 |

## Brand guidelines

| Case | 701 | 702 | 703 | 704 | 706 |
| --- | --- | --- | --- | --- | --- |
| api-ref | 10 | 10 | 0 | 0 | 0 |
| basic-docs | 10 | 8 | 0 | 0 | 3 |
| do-dont | 10 | 0 | 0 | 0 | 0 |
| docs-full | 10 | 0 | 0 | 0 | 0 |
| full | 10 | 0 | 0 | 0 | 0 |
| history-issues | 10 | 9 | 0 | 0 | 0 |
| purge-docgen | 10 | 0 | 0 | 0 | 1 |
| purge-jsdoc | 10 | 0 | 0 | 0 | 0 |
| stories-api-ref | 10 | 9 | 0 | 0 | 2 |
| when-to-use | 10 | 0 | 0 | 0 | 0 |

## Choosing components

| Case | 701 | 702 | 703 | 704 | 706 |
| --- | --- | --- | --- | --- | --- |
| docs-full | 10 | 10 | 0 | 0 | 9 |
| full | 10 | 10 | 0 | 0 | 10 |
| purge-docgen | 10 | 10 | 0 | 0 | 10 |
| purge-jsdoc | 10 | 10 | 0 | 0 | 9 |
| when-to-use | 10 | 10 | 4 | 1 | 10 |

## Files

| File | What it is |
| --- | --- |
| `scripts/extract.py` | Reads the raw transcripts and writes `reads-per-run.jsonl`, `reads-by-case.json` and `reads-by-workflow.json`. |
| `scripts/make_heatmaps.py` | Writes `charts/<page>-reads.svg` from `reads-by-case.json`. |
| `scripts/make_bars.py` | Writes `charts/reads-by-workflow.svg` from `reads-by-workflow.json`. |
| `charts/<page>-reads.svg` | One heatmap per page: rows are the cases that carry it, columns the workflows, cells reads out of 10 runs. |
| `charts/reads-by-workflow.svg` | Grouped bars: share of runs that read each page per workflow, pooled over the cases that carry it. |

Charts carry a title and legend only; captions belong to the surrounding HTML.
