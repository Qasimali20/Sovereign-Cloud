#!/usr/bin/env bash
# Verification gate: KVM present, every operator deployed, a test VM reaching Running and a test
# three-instance PostgreSQL cluster reaching Ready. Cleans up after itself. Exit 0 only if all pass.
# The first run also pre-pulls the guest image onto the node, so tenant VMs then boot in seconds.
source "$(dirname "$0")/common.sh"
need_kubectl

# A fresh namespace per run: a previous run's namespace may still be terminating.
NS="tap-verify-$(date +%s)"
IMAGE="${TAP_VM_IMAGE:-quay.io/containerdisks/ubuntu:24.04}"
failed=0
check() { if "$@"; then say "PASS: $label"; else warn "FAIL: $label"; failed=1; fi; }
cleanup() { kubectl delete namespace "$NS" --wait=false >/dev/null 2>&1 || true; }
trap cleanup EXIT

label="/dev/kvm present";                 check test -e /dev/kvm
label="KubeVirt Available";               check kubectl -n kubevirt wait kubevirt kubevirt --for condition=Available --timeout=30s
label="CDI Available";                    check kubectl wait cdi cdi --for condition=Available --timeout=30s
label="CloudNativePG operator running";   check kubectl -n cnpg-system rollout status deployment/cnpg-controller-manager --timeout=30s
label="default StorageClass exists";      check bash -c "kubectl get storageclass -o jsonpath='{.items[*].metadata.annotations}' | grep -q is-default-class"

kubectl create namespace "$NS" --dry-run=client -o yaml | kubectl apply -f - >/dev/null
kubectl -n "$NS" apply -f - >/dev/null <<YAML
apiVersion: kubevirt.io/v1
kind: VirtualMachine
metadata: {name: verify-vm}
spec:
  runStrategy: Always
  template:
    spec:
      domain:
        cpu: {cores: 1}
        memory: {guest: 1Gi}
        devices:
          disks: [{name: rootdisk, disk: {bus: virtio}}]
      volumes:
        - name: rootdisk
          containerDisk: {image: "$IMAGE"}
---
apiVersion: postgresql.cnpg.io/v1
kind: Cluster
metadata: {name: verify-db}
spec:
  instances: 3
  storage: {size: 1Gi}
YAML

say "Waiting for the test VM (first run pulls $IMAGE)"
label="test VM Running"
check kubectl -n "$NS" wait vm verify-vm --for condition=Ready --timeout=20m
say "Waiting for the test three-instance PostgreSQL cluster"
label="test PostgreSQL cluster Ready (3 instances)"
check kubectl -n "$NS" wait cluster.postgresql.cnpg.io verify-db --for condition=Ready --timeout=30m

if (( failed )); then
  warn "Verification FAILED. Inspect with: kubectl -n $NS get vm,vmi,pods,cluster -o wide (namespace is removed on exit)"
  exit 1
fi
say "All checks passed: the substrate is ready for TAP."
