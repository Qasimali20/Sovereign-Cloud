#!/usr/bin/env bash
# Install single-node k3s for TAP. Run with sudo. Safe to re-run.
#
#   sudo NODE_IP=10.0.0.10 EXTERNAL_IP=203.0.113.10 ./10-install-k3s.sh
#
# NODE_IP:     a stable address for cluster traffic (for example a static private address).
# EXTERNAL_IP: the address tenants use to reach NodePort services (SSH to VMs, PostgreSQL).
# Traefik and the service load balancer are disabled: TAP publishes tenant endpoints as NodePorts and
# its own edge is Caddy, so nothing in the cluster should claim ports 80/443.
source "$(dirname "$0")/common.sh"

[[ $EUID -eq 0 ]] || die "run with sudo"
: "${NODE_IP:?set NODE_IP}" "${EXTERNAL_IP:?set EXTERNAL_IP}"
[[ -e /dev/kvm ]] || warn "/dev/kvm is missing: virtual machines will not start (enable virtualisation)"

say "Installing k3s (stable channel) on $NODE_IP, external $EXTERNAL_IP"
curl -sfL https://get.k3s.io | INSTALL_K3S_CHANNEL="${K3S_CHANNEL:-stable}" INSTALL_K3S_EXEC="server \
  --disable traefik --disable servicelb \
  --node-ip $NODE_IP --node-external-ip $EXTERNAL_IP \
  --write-kubeconfig-mode 600" sh -

say "Giving $TARGET_USER a kubeconfig at $KUBECONFIG"
install -d -m 700 -o "$TARGET_USER" -g "$TARGET_USER" "$(dirname "$KUBECONFIG")"
install -m 600 -o "$TARGET_USER" -g "$TARGET_USER" /etc/rancher/k3s/k3s.yaml "$KUBECONFIG"

say "Waiting for the node to be Ready"
kubectl wait node --all --for condition=Ready --timeout=180s
kubectl get nodes -o wide
say "k3s $(k3s --version | head -1 | awk '{print $3}') is ready. Next: ./20-install-kubevirt.sh (no sudo)"
