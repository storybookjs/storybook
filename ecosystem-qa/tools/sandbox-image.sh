#!/usr/bin/env bash
set -euo pipefail

usage='Usage: sandbox-image.sh publish
       sandbox-image.sh build <image name>'

repository=ghcr.io/storybookjs/ecosystem-qa-sandbox
dockerfile="$(dirname "$0")/../Dockerfile"
build_args=(
  --build-arg "AGENT_UID=$(id -u)" --build-arg "AGENT_GID=$(id -g)"
  --build-arg "CLAUDE_CODE_VERSION=${CLAUDE_CODE_VERSION:?}" --build-arg "CODEX_VERSION=${CODEX_VERSION:?}"
)
tag="$(printf '%s\n' "$(sha256sum <"$dockerfile")" "${build_args[@]}" | sha256sum | cut -c1-16)"

build() {
  docker build "${build_args[@]}" -t "$1" - <"$dockerfile"
}

# Prints nothing when the registry has no such tag. Buildx exits 1 for every error, so only its
# message tells a missing tag from a registry that did not answer.
digest_of() {
  local error
  error="$(mktemp)"
  if ! docker buildx imagetools inspect "$1" --format '{{.Manifest.Digest}}' 2>"$error" &&
    [[ "$(<"$error")" != *": not found" ]]; then
    echo "::error::The registry cannot say whether $1 exists: $(<"$error")" >&2
    return 1
  fi
}

case "${1:-}" in
  build)
    build "${2:?$usage}"
    ;;
  publish)
    name="$repository:$tag"
    printf '%s' "${GH_TOKEN:?}" | docker login ghcr.io --username "${GITHUB_ACTOR:?}" --password-stdin
    digest="$(digest_of "$name")"
    if [[ -z "$digest" ]]; then
      build "$name"
      docker push "$name"
      digest="$(digest_of "$name")"
    fi
    echo "$name@$digest"
    echo "image=$repository@$digest" >>"${GITHUB_OUTPUT:?}"
    ;;
  *)
    echo "$usage" >&2
    exit 1
    ;;
esac
