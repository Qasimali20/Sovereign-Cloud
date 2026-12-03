#!/usr/bin/env bash
# Prepare the golden guest images that every tenant VM disk is cloned from.
#
# The image is imported once into a persistent volume in the tap-images namespace (pullMethod: node reuses
# the image the node has already pulled, so nothing is downloaded twice). Each VM then gets its own
# persistent disk cloned from it and enlarged to the size of its machine type.
#
#   ./50-prepare-images.sh
#   TAP_VM_IMAGE=quay.io/containerdisks/ubuntu:24.04 ./50-prepare-images.sh
source "$(dirname "$0")/common.sh"
need_kubectl

NS=tap-images
IMAGE="${TAP_VM_IMAGE:-quay.io/containerdisks/ubuntu:24.04}"
NAME="${TAP_VM_IMAGE_NAME:-ubuntu-2404}"

say "Namespace $NS and permission for tenant namespaces to clone from it"
kubectl apply -f - >/dev/null <<YAML
apiVersion: v1
kind: Namespace
metadata:
  name: $NS
  labels: {app.kubernetes.io/managed-by: tap}
---
# CDI checks that the namespace receiving a clone may read the source. Tenants have no Kubernetes access
# of their own; only TAP creates VMs, so every namespace's service accounts may clone the golden images.
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRole
metadata:
  name: tap-image-cloner
rules:
  - apiGroups: [cdi.kubevirt.io]
    resources: [datavolumes/source]
    verbs: [create]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: tap-image-cloner
  namespace: $NS
subjects:
  - kind: Group
    name: system:serviceaccounts
    apiGroup: rbac.authorization.k8s.io
roleRef:
  kind: ClusterRole
  name: tap-image-cloner
  apiGroup: rbac.authorization.k8s.io
YAML

# CDI cannot infer the access mode of k3s's local-path provisioner; declare it (single node, filesystem).
say "Describing the local-path storage class to CDI"
kubectl patch storageprofile local-path --type merge -p \
  '{"spec":{"claimPropertySets":[{"accessModes":["ReadWriteOnce"],"volumeMode":"Filesystem"}]}}' >/dev/null

say "Importing $IMAGE as $NS/$NAME"
kubectl apply -f - >/dev/null <<YAML
apiVersion: cdi.kubevirt.io/v1beta1
kind: DataVolume
metadata:
  name: $NAME
  namespace: $NS
  annotations:
    cdi.kubevirt.io/storage.bind.immediate.requested: "true"
spec:
  source:
    registry:
      url: "docker://$IMAGE"
      pullMethod: node
  storage:
    resources:
      requests:
        storage: 5Gi
YAML

kubectl -n "$NS" wait datavolume "$NAME" --for condition=Ready --timeout=30m
kubectl -n "$NS" get datavolume "$NAME"
say "Golden image ready: $NS/$NAME"
