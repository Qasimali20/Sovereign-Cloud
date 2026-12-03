#!/usr/bin/env bash
# Install the Containerized Data Importer (disk image handling for KubeVirt).
#   CDI_VERSION=v1.62.0 ./30-install-cdi.sh   # default: latest release
source "$(dirname "$0")/common.sh"
need_kubectl

VERSION="${CDI_VERSION:-$(latest_release kubevirt/containerized-data-importer)}"
BASE="https://github.com/kubevirt/containerized-data-importer/releases/download/$VERSION"
say "Installing CDI $VERSION"
kubectl apply --server-side --force-conflicts -f "$BASE/cdi-operator.yaml"
kubectl apply --server-side --force-conflicts -f "$BASE/cdi-cr.yaml"

say "Waiting for CDI to be Available"
kubectl wait cdi cdi --for condition=Available --timeout=20m
say "CDI is ready. Next: ./40-install-cnpg.sh"
