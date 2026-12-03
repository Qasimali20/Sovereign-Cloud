# Shared by the substrate scripts. Source it; do not run it.
set -euo pipefail

TARGET_USER="${SUDO_USER:-$USER}"
TARGET_HOME="$(getent passwd "$TARGET_USER" | cut -d: -f6)"
export KUBECONFIG="${KUBECONFIG:-$TARGET_HOME/.kube/tap.yaml}"

say()  { printf '\033[1;32m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m!!\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31mxx\033[0m %s\n' "$*" >&2; exit 1; }

need_kubectl() {
  command -v kubectl >/dev/null || die "kubectl not found: run 10-install-k3s.sh first"
  kubectl get nodes >/dev/null 2>&1 || die "cannot reach the cluster with KUBECONFIG=$KUBECONFIG"
}

# Latest release tag of a GitHub repository (no jq dependency).
latest_release() {
  curl -fsSL "https://api.github.com/repos/$1/releases/latest" \
    | python3 -c 'import json,sys; print(json.load(sys.stdin)["tag_name"])'
}
