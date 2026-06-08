#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: k8s/teable-uat/deploy-buildah.sh [options]

Build, push, and deploy teable-uat with buildah and k3s kubectl.

Options:
  --image-repo VALUE     Image repository (default: zot.opsuse.linkto/teable)
  --image-tag VALUE      Override image tag
  --deploy-image VALUE   Override deployed image ref after push
  --namespace VALUE      Kubernetes namespace (default: teable)
  --context VALUE        kubectl wrapper command (default: k3s kubectl)
  --no-push-latest       Do not also push the latest tag
  --use-latest           Deploy the latest tag instead of the immutable hash tag
  --timeout VALUE        Rollout timeout (default: 10m)
  --help                 Show this message

Environment:
  Load your .env first, then export it for envsubst, for example:
    set -a
    . /tmp/teable/.env
    set +a
EOF
}

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
K8S_DIR="${ROOT_DIR}/k8s/teable-uat"

build_git_hash() {
  if git -C "${ROOT_DIR}" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    git -C "${ROOT_DIR}" rev-parse --short=12 HEAD
    return
  fi

  echo "nogit"
}

image_repo="zot.opsuse.linkto/teable"
image_tag="uat-$(date -u +%Y%m%d-%H%M%S)-g$(build_git_hash)"
deploy_image=""
namespace="teable"
kubectl_cmd="${KUBECTL_CMD:-k3s kubectl}"
rollout_timeout="10m"
push_latest="true"
use_latest="false"
extra_build_args=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --image-repo)
      image_repo="$2"
      shift 2
      ;;
    --image-tag)
      image_tag="$2"
      shift 2
      ;;
    --deploy-image)
      deploy_image="$2"
      shift 2
      ;;
    --namespace)
      namespace="$2"
      shift 2
      ;;
    --context)
      kubectl_cmd="$2"
      shift 2
      ;;
    --no-push-latest)
      push_latest="false"
      shift
      ;;
    --use-latest)
      use_latest="true"
      shift
      ;;
    --timeout)
      rollout_timeout="$2"
      shift 2
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    *)
      extra_build_args+=("$1")
      shift
      ;;
  esac
done

export NAMESPACE="${NAMESPACE:-$namespace}"
namespace="${NAMESPACE}"

require_env() {
  local name="$1"
  if [[ -z "${!name:-}" ]]; then
    echo "Missing required environment variable: ${name}" >&2
    exit 1
  fi
}

required_envs=(
  NAMESPACE
  TRAEFIK_ENTRY_IP
  TEABLE_HOST
  PUBLIC_ORIGIN
  DATABASE_HOSTPORT
  PUBLIC_DATABASE_PROXY
  PRISMA_DATABASE_URL
  POSTGRES_PASSWORD
  BACKEND_OIDC_CLIENT_ID
  BACKEND_OIDC_CLIENT_SECRET
  BACKEND_OIDC_USER_INFO_URL
  BACKEND_OIDC_TOKEN_URL
  BACKEND_OIDC_AUTHORIZATION_URL
  BACKEND_OIDC_ISSUER
  BACKEND_OIDC_OTHER
  BACKEND_JWT_SECRET
  BACKEND_SESSION_SECRET
  REDIS_PASSWORD
  MINIO_ROOT_USER
  MINIO_ROOT_PASSWORD
  MINIO_HOST
  MINIO_PUBLIC_ORIGIN
  MINIO_PUBLIC_PORT
  MINIO_USE_SSL
)

for env_name in "${required_envs[@]}"; do
  require_env "${env_name}"
done

immutable_image="${image_repo}:${image_tag}"
latest_image="${image_repo}:latest"

echo "==> Building image ${immutable_image}"
"${ROOT_DIR}/scripts/build-image-buildah.sh" --tag "${immutable_image}" "${extra_build_args[@]}"

echo "==> Pushing image ${immutable_image}"
buildah push "${immutable_image}" "docker://${immutable_image}"

if [[ "${push_latest}" == "true" ]]; then
  echo "==> Tagging and pushing ${latest_image}"
  buildah tag "${immutable_image}" "${latest_image}"
  buildah push "${latest_image}" "docker://${latest_image}"
fi

if [[ -z "${deploy_image}" ]]; then
  if [[ "${use_latest}" == "true" ]]; then
    deploy_image="${latest_image}"
  else
    deploy_image="${immutable_image}"
  fi
fi

if [[ "${deploy_image}" == "${latest_image}" ]]; then
  export TEABLE_IMAGE_PULL_POLICY="${TEABLE_IMAGE_PULL_POLICY:-Always}"
else
  export TEABLE_IMAGE_PULL_POLICY="${TEABLE_IMAGE_PULL_POLICY:-IfNotPresent}"
fi
export TEABLE_IMAGE="${deploy_image}"

apply_manifest() {
  local file_name="$1"
  envsubst < "${K8S_DIR}/${file_name}" | sh -c "${kubectl_cmd} apply -f -"
}

echo "==> Deploying ${TEABLE_IMAGE} to namespace ${namespace}"
apply_manifest namespace.yaml
apply_manifest secret.yaml
apply_manifest pvc.yaml
apply_manifest postgres.yaml
apply_manifest configmap.yaml
apply_manifest service.yaml
apply_manifest redis.yaml
apply_manifest minio.yaml
apply_manifest minio-ingress.yaml
sh -c "${kubectl_cmd} -n ${namespace} delete job minio-init-buckets --ignore-not-found"
apply_manifest minio-init-buckets.yaml
apply_manifest deployment.yaml
apply_manifest ingress.yaml

if [[ "${deploy_image}" == "${latest_image}" ]]; then
  echo "==> latest tag in use, forcing rollout restart"
  sh -c "${kubectl_cmd} -n ${namespace} rollout restart deployment/teable"
fi

echo "==> Waiting for rollout"
sh -c "${kubectl_cmd} -n ${namespace} rollout status deployment/teable --timeout=${rollout_timeout}"

echo "Done"
echo "  immutable image: ${immutable_image}"
if [[ "${push_latest}" == "true" ]]; then
  echo "  latest image:    ${latest_image}"
fi
echo "  deployed image:  ${deploy_image}"
