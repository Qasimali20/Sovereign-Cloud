#!/usr/bin/env bash
# Install the KubeVirt operator and custom resource. Uses hardware virtualisation (KVM).
#   ./20-install-kubevirt.sh            # latest stable
#   KUBEVIRT_VERSION=v1.6.0 ./20-install-kubevirt.sh
source "$(dirname "$0")/common.sh"
need_kubectl

VERSION="${KUBEVIRT_VERSION:-$(curl -fsSL https://storage.googleapis.com/kubevirt-prow/release/kubevirt/kubevirt/stable.txt)}"
BASE="https://github.com/kubevirt/kubevirt/releases/download/$VERSION"
say "Installing KubeVirt $VERSION"
kubectl apply --server-side --force-conflicts -f "$BASE/kubevirt-operator.yaml"
kubectl apply --server-side --force-conflicts -f "$BASE/kubevirt-cr.yaml"

say "Waiting for KubeVirt to be Available (pulls images; slow on Wi-Fi)"
kubectl -n kubevirt wait kubevirt kubevirt --for condition=Available --timeout=30m
kubectl -n kubevirt get kubevirt kubevirt -o jsonpath='{.status.observedKubeVirtVersion}{"\n"}'
say "KubeVirt is ready. Next: ./30-install-cdi.sh"
