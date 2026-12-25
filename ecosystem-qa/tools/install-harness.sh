#!/usr/bin/env bash
# Installs the pnpm release that package.json pins, verified against the locked one, then the harness.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
pinned="$(node -p "require('./package.json').packageManager")"
pinned="${pinned#pnpm@}"
pinned="${pinned%%+*}"
bash .github/actions/setup-node-and-install/package-managers/install.sh "pnpm=$pinned"
pnpm --dir ecosystem-qa install --frozen-lockfile
