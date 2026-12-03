#!/usr/bin/env bash
# Install the CloudNativePG operator (managed PostgreSQL).
#   CNPG_VERSION=v1.27.0 ./40-install-cnpg.sh   # default: latest release
source "$(dirname "$0")/common.sh"
need_kubectl

VERSION="${CNPG_VERSION:-$(latest_release cloudnative-pg/cloudnative-pg)}"
say "Installing CloudNativePG $VERSION"
kubectl apply --server-side -f \
  "https://github.com/cloudnative-pg/cloudnative-pg/releases/download/$VERSION/cnpg-${VERSION#v}.yaml"

say "Waiting for the operator"
kubectl -n cnpg-system rollout status deployment/cnpg-controller-manager --timeout=10m
say "CloudNativePG is ready. Next: ./99-verify.sh"
