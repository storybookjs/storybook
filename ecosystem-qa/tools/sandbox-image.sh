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

case "${1:-}" in
  build)
    build "${2:?$usage}"
    ;;
  publish)
    name="$repository:$tag"
    printf '%s' "${GH_TOKEN:?}" | docker login ghcr.io --username "${GITHUB_ACTOR:?}" --password-stdin
    if ! docker buildx imagetools inspect "$name" >/dev/null 2>&1; then
      build "$name"
      docker push "$name"
    fi
    digest="$(docker buildx imagetools inspect "$name" --format '{{.Manifest.Digest}}')"
    echo "$name@$digest"
    echo "image=$repository@$digest" >>"${GITHUB_OUTPUT:?}"
    ;;
  *)
    echo "$usage" >&2
    exit 1
    ;;
esac
