# 空白 k3s 首次部署 Teable

以下命令默认在 `fish` 中执行。

## 1. 进入目录并校验基础设施

```fish
cd /home/zxiph/REPO/teable
mkdir -p /tmp/teable

k3s kubectl get clusterissuer letsencrypt-http01
k3s kubectl -n kube-system get svc traefik
```

## 2. 构建并推送镜像

```fish
set IMAGE_TAG "online-"(date -u +%Y%m%d-%H%M%S)"-g"(git rev-parse --short=12 HEAD)
set IMAGE_REF "zot.opsuse.linkto/teable:$IMAGE_TAG"

./scripts/build-image-buildah.sh --tag "$IMAGE_REF"
buildah push "$IMAGE_REF" "docker://$IMAGE_REF"
```

## 3. 固定域名和入口 IP

```fish
set PUBLIC_IP (k3s kubectl get nodes -o jsonpath='{.items[0].status.addresses[0].address}')
test -n "$PUBLIC_IP"; or begin
    echo '缺少节点 ExternalIP，无法签发 letsencrypt-http01 证书'
    exit 1
end

set TRAEFIK_ENTRY_IP (k3s kubectl -n kube-system get svc traefik -o jsonpath='{.spec.clusterIP}')
test -n "$TRAEFIK_ENTRY_IP"; or begin
    echo '未取到 traefik ClusterIP'
    exit 1
end

set TEABLE_HOST teable.opsuse.linkto
set MINIO_HOST minio-teable.opsuse.linkto

printf '%s -> %s\n' "$TEABLE_HOST" "$PUBLIC_IP"
printf '%s -> %s\n' "$MINIO_HOST" "$PUBLIC_IP"
```

在 `opsuse.linkto` DNS 中创建这两条 A 记录后再继续。

```fish
dig +short $TEABLE_HOST
dig +short $MINIO_HOST
```

## 4. 写入 `.env`

```fish
set POSTGRES_PASSWORD (openssl rand -hex 16)
set REDIS_PASSWORD (openssl rand -hex 16)
set MINIO_ROOT_PASSWORD (openssl rand -hex 16)
set BACKEND_JWT_SECRET (openssl rand -hex 24)
set BACKEND_SESSION_SECRET (openssl rand -hex 24)

read --prompt-str 'BACKEND_OIDC_CLIENT_ID: ' BACKEND_OIDC_CLIENT_ID
read --silent --prompt-str 'BACKEND_OIDC_CLIENT_SECRET: ' BACKEND_OIDC_CLIENT_SECRET
printf '\n'

set ESC_IMAGE_REF (string escape --style=script -- "$IMAGE_REF")
set ESC_TEABLE_HOST (string escape --style=script -- "$TEABLE_HOST")
set ESC_MINIO_HOST (string escape --style=script -- "$MINIO_HOST")
set ESC_PUBLIC_ORIGIN (string escape --style=script -- "https://$TEABLE_HOST")
set ESC_MINIO_PUBLIC_ORIGIN (string escape --style=script -- "https://$MINIO_HOST")
set ESC_TRAEFIK_ENTRY_IP (string escape --style=script -- "$TRAEFIK_ENTRY_IP")
set ESC_PUBLIC_DATABASE_PROXY (string escape --style=script -- "$PUBLIC_IP:30432")
set ESC_PRISMA_DATABASE_URL (string escape --style=script -- "postgresql://teable:$POSTGRES_PASSWORD@postgres.teable.svc.cluster.local:5432/teable?schema=public&statement_cache_size=1")
set ESC_POSTGRES_PASSWORD (string escape --style=script -- "$POSTGRES_PASSWORD")
set ESC_REDIS_PASSWORD (string escape --style=script -- "$REDIS_PASSWORD")
set ESC_MINIO_ROOT_PASSWORD (string escape --style=script -- "$MINIO_ROOT_PASSWORD")
set ESC_BACKEND_JWT_SECRET (string escape --style=script -- "$BACKEND_JWT_SECRET")
set ESC_BACKEND_SESSION_SECRET (string escape --style=script -- "$BACKEND_SESSION_SECRET")
set ESC_BACKEND_OIDC_CLIENT_ID (string escape --style=script -- "$BACKEND_OIDC_CLIENT_ID")
set ESC_BACKEND_OIDC_CLIENT_SECRET (string escape --style=script -- "$BACKEND_OIDC_CLIENT_SECRET")
set ESC_BACKEND_OIDC_ISSUER (string escape --style=script -- 'https://auth.link-to.cn/oidc')
set ESC_BACKEND_OIDC_AUTHORIZATION_URL (string escape --style=script -- 'https://auth.link-to.cn/oidc/auth')
set ESC_BACKEND_OIDC_TOKEN_URL (string escape --style=script -- 'https://auth.link-to.cn/oidc/token')
set ESC_BACKEND_OIDC_USER_INFO_URL (string escape --style=script -- 'https://auth.link-to.cn/oidc/me')
set ESC_BACKEND_OIDC_END_SESSION_URL (string escape --style=script -- 'https://auth.link-to.cn/oidc/session/end')
set ESC_BACKEND_OIDC_POST_LOGOUT_REDIRECT_URL (string escape --style=script -- "https://$TEABLE_HOST/auth/login")
set ESC_BACKEND_OIDC_OTHER (string escape --style=script -- '{"scope":["openid","profile","email"]}')

begin
    printf 'NAMESPACE=%s\n' 'teable'
    printf 'TRAEFIK_ENTRY_IP=%s\n' "$ESC_TRAEFIK_ENTRY_IP"
    printf 'TEABLE_IMAGE=%s\n' "$ESC_IMAGE_REF"
    printf 'TEABLE_IMAGE_PULL_POLICY=%s\n' 'IfNotPresent'
    printf 'TEABLE_HOST=%s\n' "$ESC_TEABLE_HOST"
    printf 'MINIO_HOST=%s\n' "$ESC_MINIO_HOST"
    printf 'PUBLIC_ORIGIN=%s\n' "$ESC_PUBLIC_ORIGIN"
    printf 'MINIO_PUBLIC_ORIGIN=%s\n' "$ESC_MINIO_PUBLIC_ORIGIN"
    printf 'MINIO_PUBLIC_PORT=%s\n' '443'
    printf 'MINIO_USE_SSL=%s\n' 'true'
    printf 'DATABASE_HOSTPORT=%s\n' 'postgres.teable.svc.cluster.local:5432'
    printf 'PUBLIC_DATABASE_PROXY=%s\n' "$ESC_PUBLIC_DATABASE_PROXY"
    printf 'PRISMA_DATABASE_URL=%s\n' "$ESC_PRISMA_DATABASE_URL"
    printf 'POSTGRES_PASSWORD=%s\n' "$ESC_POSTGRES_PASSWORD"
    printf 'REDIS_PASSWORD=%s\n' "$ESC_REDIS_PASSWORD"
    printf 'MINIO_ROOT_USER=%s\n' 'teable'
    printf 'MINIO_ROOT_PASSWORD=%s\n' "$ESC_MINIO_ROOT_PASSWORD"
    printf 'BACKEND_JWT_SECRET=%s\n' "$ESC_BACKEND_JWT_SECRET"
    printf 'BACKEND_SESSION_SECRET=%s\n' "$ESC_BACKEND_SESSION_SECRET"
    printf 'BACKEND_OIDC_CLIENT_ID=%s\n' "$ESC_BACKEND_OIDC_CLIENT_ID"
    printf 'BACKEND_OIDC_CLIENT_SECRET=%s\n' "$ESC_BACKEND_OIDC_CLIENT_SECRET"
    printf 'BACKEND_OIDC_ISSUER=%s\n' "$ESC_BACKEND_OIDC_ISSUER"
    printf 'BACKEND_OIDC_AUTHORIZATION_URL=%s\n' "$ESC_BACKEND_OIDC_AUTHORIZATION_URL"
    printf 'BACKEND_OIDC_TOKEN_URL=%s\n' "$ESC_BACKEND_OIDC_TOKEN_URL"
    printf 'BACKEND_OIDC_USER_INFO_URL=%s\n' "$ESC_BACKEND_OIDC_USER_INFO_URL"
    printf 'BACKEND_OIDC_END_SESSION_URL=%s\n' "$ESC_BACKEND_OIDC_END_SESSION_URL"
    printf 'BACKEND_OIDC_POST_LOGOUT_REDIRECT_URL=%s\n' "$ESC_BACKEND_OIDC_POST_LOGOUT_REDIRECT_URL"
    printf 'BACKEND_OIDC_OTHER=%s\n' "$ESC_BACKEND_OIDC_OTHER"
end > /tmp/teable/.env
```

## 5. 渲染固定 YAML

```fish
for name in namespace secret pvc postgres configmap service redis minio minio-init-buckets minio-ingress deployment ingress
    bash -lc "set -a && . /tmp/teable/.env && set +a && envsubst < teable-uat/$name.yaml > /tmp/teable/$name.yaml"
end
```

## 6. 按顺序部署

```fish
k3s kubectl apply -f /tmp/teable/namespace.yaml
k3s kubectl apply -f /tmp/teable/secret.yaml
k3s kubectl apply -f /tmp/teable/pvc.yaml
k3s kubectl apply -f /tmp/teable/postgres.yaml
k3s kubectl -n teable rollout status statefulset/postgres --timeout=10m

k3s kubectl apply -f /tmp/teable/configmap.yaml
k3s kubectl apply -f /tmp/teable/service.yaml
k3s kubectl apply -f /tmp/teable/redis.yaml
k3s kubectl apply -f /tmp/teable/minio.yaml
k3s kubectl -n teable rollout status statefulset/redis --timeout=10m
k3s kubectl -n teable rollout status statefulset/minio --timeout=10m

k3s kubectl apply -f /tmp/teable/ingress.yaml
k3s kubectl apply -f /tmp/teable/minio-ingress.yaml
k3s kubectl -n teable wait --for=condition=Ready certificate/teable-tls --timeout=15m
k3s kubectl -n teable wait --for=condition=Ready certificate/teable-minio-tls --timeout=15m

k3s kubectl -n teable delete job minio-init-buckets --ignore-not-found
k3s kubectl apply -f /tmp/teable/minio-init-buckets.yaml
k3s kubectl -n teable wait --for=condition=complete job/minio-init-buckets --timeout=10m

k3s kubectl apply -f /tmp/teable/deployment.yaml
k3s kubectl -n teable rollout status deployment/teable --timeout=10m
```

## 7. 验证

```fish
k3s kubectl -n teable get pods,svc,ingress,certificate,pvc,job
printf 'Teable: https://%s\n' "$TEABLE_HOST"
printf 'MinIO:  https://%s\n' "$MINIO_HOST"
printf 'DB:     %s\n' "$PUBLIC_DATABASE_PROXY"
```

## 8. 首次成功后手动另存

```text
/tmp/teable/.env
/tmp/teable/namespace.yaml
/tmp/teable/secret.yaml
/tmp/teable/pvc.yaml
/tmp/teable/postgres.yaml
/tmp/teable/configmap.yaml
/tmp/teable/service.yaml
/tmp/teable/redis.yaml
/tmp/teable/minio.yaml
/tmp/teable/minio-init-buckets.yaml
/tmp/teable/minio-ingress.yaml
/tmp/teable/deployment.yaml
/tmp/teable/ingress.yaml
```

## 9. 仅更新 Teable 镜像

```fish
set IMAGE_TAG "online-"(date -u +%Y%m%d-%H%M%S)"-g"(git rev-parse --short=12 HEAD)
set IMAGE_REF "zot.opsuse.linkto/teable:$IMAGE_TAG"

./scripts/build-image-buildah.sh --tag "$IMAGE_REF"
buildah push "$IMAGE_REF" "docker://$IMAGE_REF"

k3s kubectl -n teable set image deployment/teable teable="$IMAGE_REF"
k3s kubectl -n teable rollout status deployment/teable --timeout=10m
```

`db-migrate` 保持使用官方镜像，无需单独更新。

admin@linkto.cn

testuser@linkto.lan1