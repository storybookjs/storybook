#!/usr/bin/env bash
set -euo pipefail

usage='Usage: sandbox-image.sh publish
       sandbox-image.sh verify <image>@<digest>
       sandbox-image.sh build <image name>'

repository=ghcr.io/storybookjs/ecosystem-qa-sandbox
workflow=.github/workflows/ecosystem-qa-sweep.yml
# The image job runs on these refs only.
protected_refs=(refs/heads/next refs/heads/qa/plans)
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

# Whoever can write the package can push under a tag, so only an attestation says which run built
# a digest. --source-ref takes one ref, so each protected ref is checked on its own.
verify() {
  local ref failures=''
  for ref in "${protected_refs[@]}"; do
    if failures+="$(gh attestation verify "oci://$1" --repo "${GITHUB_REPOSITORY:?}" \
      --cert-identity "https://github.com/$GITHUB_REPOSITORY/$workflow@$ref" --source-ref "$ref" 2>&1)"$'\n'; then
      return 0
    fi
  done
  echo "::warning::No attestation says that $workflow of $GITHUB_REPOSITORY built $1 on ${protected_refs[0]} or ${protected_refs[1]}." >&2
  printf '%s' "$failures" >&2
  return 1
}

case "${1:-}" in
  build)
    build "${2:?$usage}"
    ;;
  verify)
    verify "${2:?$usage}"
    ;;
  publish)
    name="$repository:$tag"
    printf '%s' "${GH_TOKEN:?}" | docker login ghcr.io --username "${GITHUB_ACTOR:?}" --password-stdin
    digest="$(digest_of "$name")"
    if [[ -n "$digest" ]] && ! verify "$repository@$digest"; then
      echo "::warning::$name points to $digest, which no protected run built, so this run builds it again." >&2
      digest=''
    fi
    pushed=''
    if [[ -z "$digest" ]]; then
      build "$name"
      # The digest this push printed: the tag may already point elsewhere by the time it is read.
      # Not tee /dev/stderr: Linux cannot open that path again when stderr is a socket.
      output="$(docker push "$name")"
      printf '%s\n' "$output" >&2
      pushed="$(sed -n 's/.*digest: \(sha256:[0-9a-f]\{64\}\).*/\1/p' <<<"$output")"
      if [[ -z "$pushed" ]]; then
        echo "::error::docker push $name printed no digest." >&2
        exit 1
      fi
      digest="$pushed"
    fi
    echo "$name@$digest"
    printf 'image=%s\npushed=%s\n' "$repository@$digest" "$pushed" >>"${GITHUB_OUTPUT:?}"
    ;;
  *)
    echo "$usage" >&2
    exit 1
    ;;
esac
