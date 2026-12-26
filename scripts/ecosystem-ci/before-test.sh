#!/bin/bash
set -e

TEMPLATE=${1:?Usage: $0 <template>}

# Copies the resolutions into the sandbox, sets up Playwright and installs the sandbox.
node ./scripts/ecosystem-ci/before-test.js "$TEMPLATE"
