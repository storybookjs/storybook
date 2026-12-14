#!/usr/bin/env bash
set -euo pipefail

# The paths of `on.pull_request.paths` in ecosystem-qa-pr.yml, as globs; a unit test keeps the two lists equal.
harness=(
  'ecosystem-qa/**'
  '.github/workflows/ecosystem-qa.yml' '.github/workflows/ecosystem-qa-pr.yml'
  '.github/workflows/ecosystem-qa-static.yml' '.github/workflows/ecosystem-qa-sweep.yml'
  'agent-eval/lib/usage.ts' 'agent-eval/lib/utils/type.ts' 'scripts/utils/gh.ts'
  '.nvmrc' '.github/actions/setup-node-and-install/package-managers/**'
)
# What no sweep executes, so a change on the default branch there leaves a running chain alone.
unused=('ecosystem-qa/plans/**' 'ecosystem-qa/README.md' 'ecosystem-qa/RUNBOOK.md' '.github/workflows/ecosystem-qa-pr.yml' 'ecosystem-qa/**/*.test.ts')

if [[ "${1:-}" == --paths ]]; then
  printf '%s\n' "${harness[@]}"
  exit 0
fi

usage='Usage: harness-drift.sh <default branch> <where HEAD is> <what to do>
       harness-drift.sh --paths'
default_branch="${1:?$usage}"
where="${2:?$usage}"
fix="${3:?$usage}"

# Only the two trees are compared, so a checkout of depth 1 is enough.
git fetch --no-tags --depth=1 origin "refs/heads/$default_branch"
drift="$(git -c core.quotePath=false diff --name-only FETCH_HEAD HEAD -- "${harness[@]/#/:(glob)}" "${unused[@]/#/:(glob,exclude)}")"
if [[ -n "$drift" ]]; then
  count="$(wc -l <<<"$drift")"
  shown="$(head -n 5 <<<"$drift" | paste -sd ' ' -)"
  if ((count > 5)); then shown+=" and $((count - 5)) more"; fi
  echo "::error::The harness or the workflow $where differs from $default_branch in $shown. $fix"
  exit 1
fi
