#!/usr/bin/env bash
set -euo pipefail

usage='Usage: harness-drift.sh <default branch> <where HEAD is> <what to do>'
default_branch="${1:?$usage}"
where="${2:?$usage}"
fix="${3:?$usage}"

# Only the two trees are compared, so a checkout of depth 1 is enough.
git fetch --no-tags --depth=1 origin "refs/heads/$default_branch"
drift="$(git -c core.quotePath=false diff --name-only FETCH_HEAD HEAD -- ecosystem-qa ':(exclude)ecosystem-qa/plans' .github/workflows/ecosystem-qa.yml)"
if [[ -n "$drift" ]]; then
  count="$(wc -l <<<"$drift")"
  shown="$(head -n 5 <<<"$drift" | paste -sd ' ' -)"
  if ((count > 5)); then shown+=" and $((count - 5)) more"; fi
  echo "::error::The harness or the workflow $where differs from $default_branch in $shown. $fix"
  exit 1
fi
