#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: scripts/build-image-buildah.sh [options]

Build the Teable image locally with buildah.

Options:
  --file PATH             Dockerfile path (default: dockers/teable/Dockerfile)
  --tag NAME              Local image tag (default: teable-local:YYYYmmdd-HHMMSS)
  --platform VALUE        Target platform (default: linux/amd64)
  --target NAME           Build a specific Dockerfile stage
  --build-version VALUE   Override BUILD_VERSION
  --enable-csp VALUE      ENABLE_CSP build arg (default: false)
  --build-arg ARG=VALUE   Extra build arg, repeatable
  --no-pull               Do not pull newer base images
  --no-layers             Disable layered builds
  --help                  Show this message
EOF
}

build_release_timestamp() {
  if [[ -n "${TEABLE_RELEASE_TIMESTAMP:-}" ]]; then
    date -u -d "${TEABLE_RELEASE_TIMESTAMP}" +"%Y-%m-%dT%H-%M-%SZ"
    return
  fi

  date -u +"%Y-%m-%dT%H-%M-%SZ"
}

build_git_hash() {
  if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    git rev-parse --short=12 HEAD
    return
  fi

  echo "nogit"
}

dockerfile="dockers/teable/Dockerfile"
git_hash="$(build_git_hash)"
tag="teable-local:$(date -u +%Y%m%d-%H%M%S)-g${git_hash}"
platform="linux/amd64"
target=""
enable_csp="false"
pull_flag="--pull"
layers_flag="--layers"
release_timestamp="$(build_release_timestamp)"
release_sequence="${GITHUB_RUN_NUMBER:-1}"
build_version="release.${release_timestamp}.${release_sequence}"
declare -a extra_build_args=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --file)
      dockerfile="$2"
      shift 2
      ;;
    --tag)
      tag="$2"
      shift 2
      ;;
    --platform)
      platform="$2"
      shift 2
      ;;
    --target)
      target="$2"
      shift 2
      ;;
    --build-version)
      build_version="$2"
      shift 2
      ;;
    --enable-csp)
      enable_csp="$2"
      shift 2
      ;;
    --build-arg)
      extra_build_args+=("$2")
      shift 2
      ;;
    --no-pull)
      pull_flag=""
      shift
      ;;
    --no-layers)
      layers_flag=""
      shift
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    *)
      echo "Unknown argument: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if [[ -z "$dockerfile" ]]; then
  echo "--file must not be empty" >&2
  exit 1
fi

if [[ -z "$tag" ]]; then
  echo "--tag must not be empty" >&2
  exit 1
fi

if [[ -z "$platform" ]]; then
  echo "--platform must not be empty" >&2
  exit 1
fi

declare -a cmd=(
  buildah
  bud
)

if [[ -n "$pull_flag" ]]; then
  cmd+=("$pull_flag")
fi

if [[ -n "$layers_flag" ]]; then
  cmd+=("$layers_flag")
fi

cmd+=(
  --platform "$platform"
  -f "$dockerfile"
  --build-arg "BUILD_VERSION=$build_version"
  --build-arg "ENABLE_CSP=$enable_csp"
)

if [[ -n "$target" ]]; then
  cmd+=(--target "$target")
fi

for build_arg in "${extra_build_args[@]}"; do
  cmd+=(--build-arg "$build_arg")
done

cmd+=(
  -t "$tag"
  .
)

echo "Using buildah local image build path"
echo "  dockerfile: $dockerfile"
echo "  tag:        $tag"
echo "  platform:   $platform"
echo "  version:    $build_version"
printf '  command:'
printf ' %q' "${cmd[@]}"
printf '\n'

"${cmd[@]}"
