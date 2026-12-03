#!/usr/bin/env bash
# TAP health check, run every minute by tap-health.timer. Checks every layer the platform depends on, writes
# the result to $STATE_DIR/health.json, and alerts only when a check changes state (failing or recovered),
# so a long outage is one alert, not one per minute.
#
# Settings (environment):
#   TAP_ALERT_WEBHOOK  Slack/Teams/Google Chat style incoming webhook; receives {"text": "..."} (empty: log only)
#   TAP_EDGE_URL       default http://127.0.0.1:5170
#   KUBECONFIG         default ~/.kube/tap.yaml
set -uo pipefail

EDGE=${TAP_EDGE_URL:-http://127.0.0.1:5170}
export KUBECONFIG=${KUBECONFIG:-$HOME/.kube/tap.yaml}
export PATH=/usr/local/bin:/usr/bin:/bin
STATE_DIR=${XDG_STATE_HOME:-$HOME/.local/state}/tap
CATALOG=${TAP_CATALOG_PATH:-$HOME/tap/backend/catalog/example.yaml}
mkdir -p "$STATE_DIR"

declare -A RESULT DETAIL
check() {  # name, command...
  local name=$1; shift
  local out
  if out=$("$@" 2>&1); then RESULT[$name]=ok; DETAIL[$name]=""
  else RESULT[$name]=fail; DETAIL[$name]=$(echo "$out" | tail -1 | cut -c1-200); fi
}

check api            curl -fsS -m 5 "$EDGE/healthz"
check console        bash -c "curl -fsS -m 5 '$EDGE/' | grep -q 'id=\"root\"'"
check database       docker exec tap-postgres pg_isready -U tap -d tap -q
check k8s_node       bash -c "kubectl get nodes --no-headers | awk '\$2 != \"Ready\" {bad=1} END {exit bad}'"
check kubevirt       kubectl -n kubevirt wait kubevirt kubevirt --for condition=Available --timeout=5s
check cnpg_operator  kubectl -n cnpg-system wait deployment cnpg-controller-manager --for condition=Available --timeout=5s
check disk           bash -c "df --output=pcent / | tail -1 | tr -dc 0-9 | awk '{exit \$1 >= 90}'"
check backup_fresh   bash -c "find '${TAP_BACKUP_DIR:-$HOME/tap-backups}' -name 'tap-*.dump' -mmin -1560 | grep -q ."
# Every model server the catalogue routes to.
while read -r url; do
  check "model ${url#http://}" curl -fsS -m 5 "$url/models"
done < <(grep -oE 'https?://[^],[:space:]]+/v1' "$CATALOG" | sort -u)

# Compare with the previous run and alert on changes.
PREV="$STATE_DIR/health.prev"; touch "$PREV"
changes=()
for name in "${!RESULT[@]}"; do
  before=$(grep -F "$name=" "$PREV" | head -1 | cut -d= -f2)
  now=${RESULT[$name]}
  if [[ -n $before && $before != "$now" ]]; then
    [[ $now == fail ]] && changes+=("🔴 $name is failing: ${DETAIL[$name]}") || changes+=("🟢 $name recovered")
  elif [[ -z $before && $now == fail ]]; then
    changes+=("🔴 $name is failing: ${DETAIL[$name]}")
  fi
done
for name in "${!RESULT[@]}"; do echo "$name=${RESULT[$name]}"; done | sort > "$PREV"

python3 - "$STATE_DIR/health.json" <<PY
import json, sys, time
results = {$(for n in "${!RESULT[@]}"; do printf '%s: {"ok": %s, "detail": %s},' "$(python3 -c 'import json,sys;print(json.dumps(sys.argv[1]))' "$n")" "$([[ ${RESULT[$n]} == ok ]] && echo True || echo False)" "$(python3 -c 'import json,sys;print(json.dumps(sys.argv[1]))' "${DETAIL[$n]}")"; done)}
json.dump({"checked_at": time.time(), "ok": all(r["ok"] for r in results.values()), "checks": results},
          open(sys.argv[1], "w"), indent=1, sort_keys=True)
PY

if (( ${#changes[@]} )); then
  message="TAP on $(hostname): $(printf '%s; ' "${changes[@]}")"
  echo "$(date -u +%FT%TZ) $message"
  if [[ -n ${TAP_ALERT_WEBHOOK:-} ]]; then
    curl -fsS -m 10 -H 'Content-Type: application/json' \
      -d "$(python3 -c 'import json,sys;print(json.dumps({"text": sys.argv[1]}))' "$message")" \
      "$TAP_ALERT_WEBHOOK" >/dev/null || echo "alert webhook failed"
  fi
fi
