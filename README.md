# TAP

TAP is a multi-tenant sovereign cloud. Customers self-provision virtual machines, managed PostgreSQL and
private LLM endpoints from a console and an API, on Kubernetes infrastructure operated by TMC.

The design follows the TMC Sovereign Cloud platform architecture. **Continuing on a new host? Start with
[`HANDOVER.md`](HANDOVER.md)**: background, current state, setup on a fresh server and open items.

```
Console (React)  ·  API clients  ·  OpenAI SDKs
                 │  HTTPS
           Edge (Caddy): console + /v1 on one origin
                 │
Control plane (FastAPI): auth, tenancy, catalogue, operations, metering
      │                                  │
  Orchestrator                      ModelBackend
  (KubeVirt VMs, CloudNativePG)     (OpenAI protocol: vLLM, vLLM-Ascend, MindIE)
      │                                  │
  Kubernetes (k3s), namespace       Model servers
  per project
```

Only the `Orchestrator` and the `ModelBackend` know how infrastructure is provisioned. The console, API,
tenancy and metering sit above them and are independent of the hardware. That is how the same code runs on
the DGX Spark development fleet today and on other accelerators, such as Huawei Ascend, in production.

## Repository

| Path | What it is |
|---|---|
| `backend/app/api/` | REST routes under `/v1`: auth, catalogue, VMs, databases, LLM endpoints, operations, usage, chat |
| `backend/app/services.py` | Resource lifecycle: validate, quota, apply, record, read status, advance operations |
| `backend/app/orchestrator/` | `Orchestrator` interface, a Kubernetes implementation (Jinja manifests) and an in-memory one |
| `backend/app/model_backend.py` | `ModelBackend`: one OpenAI-protocol client with replica failover |
| `backend/app/metering.py` | Usage sampler and rating against the prices frozen in each resource |
| `backend/catalog/*.yaml` | The catalogue per platform: flavours, plans, models and their upstreams, prices |
| `backend/migrations/` | Alembic migrations (PostgreSQL) |
| `console/` | Vite + React + TypeScript + MUI single-page console |
| `deploy/substrate/` | k3s, KubeVirt, CDI and CloudNativePG install scripts, plus a verification gate |
| `deploy/app/` | API systemd unit and `deploy-app.sh` |
| `deploy/edge/Caddyfile` | The edge: TLS (with a domain), console, `/v1` reverse proxy |

## Running it

### 1. Substrate (once per host)

```bash
sudo NODE_IP=<stable cluster address> EXTERNAL_IP=<address tenants use> deploy/substrate/10-install-k3s.sh
deploy/substrate/20-install-kubevirt.sh
deploy/substrate/30-install-cdi.sh
deploy/substrate/40-install-cnpg.sh
deploy/substrate/50-prepare-images.sh  # golden Ubuntu image that every VM disk is cloned from
deploy/substrate/99-verify.sh     # boots a test VM and a 3-instance PostgreSQL cluster, then cleans up
```

### 2. Control plane and console

Create `backend/.env`. Settings use the `TAP_` prefix; see `backend/app/config.py` for all of them.

```bash
TAP_DATABASE_URL=postgresql+psycopg://tap:<password>@127.0.0.1:5436/tap
TAP_SECRET_KEY=<at least 32 random characters>
TAP_PUBLIC_BASE_URL=https://cloud.example.com      # what tenants see as the API base
TAP_NODE_PUBLIC_ADDRESS=<address for SSH and PostgreSQL NodePorts>
TAP_ORCHESTRATOR=kubernetes                          # or "fake" to simulate the substrate
TAP_KUBECONFIG=/home/<user>/.kube/tap.yaml
TAP_CATALOG_PATH=/path/to/backend/catalog/example.yaml
```

Then deploy, and create a tenant:

```bash
deploy/app/deploy-app.sh
cd backend && uv run python -m app.seed --org "Acme" --slug acme --email admin@acme.example \
  --name "Acme Admin" --project acme-prod      # prints a one-time password
```

### Development

```bash
cd backend && uv sync && uv run pytest -q && uv run ruff check .
TAP_ORCHESTRATOR=fake uv run uvicorn app.main:create_app --factory --port 5171 --reload
cd console && npm ci && npm run dev      # http://localhost:5172, proxies /v1 to :5171
```

Tests run against SQLite with the in-memory orchestrator and model backend. They cover tenant isolation,
every lifecycle, both chat surfaces and the billing arithmetic.

## API

Every `/v1` route needs a bearer JWT from `POST /v1/auth/login`. The exceptions are login itself and the
OpenAI-compatible routes, which take an endpoint's `sk-tmc-…` key. OpenAPI is served at `/v1/docs`.

- **Creating a resource** (`POST /v1/projects/{p}/vms | databases | llm`) returns `202` with an operation.
  Poll `GET /v1/operations/{id}` until it is `succeeded` or `failed`.
- **Isolation:** another tenant's project, resource or operation always returns `404`.
- **Usage:** `GET /v1/projects/{p}/usage` integrates the meter readings into vCPU-hours, GB-hours and
  tokens, and prices them with the rates frozen in each resource when it was created.

## Operations

| What | How |
|---|---|
| Backups | `tap-backup.timer` runs `deploy/ops/backup-db.sh` nightly at 02:30. It writes a `pg_dump` to `~/tap-backups` (the newest 14 are kept), proves the dump by restoring it into a scratch database and comparing row counts, then copies it off the host (`TAP_BACKUP_REMOTE`, set in `~/.config/tap/backup.env`). |
| Restore | `docker exec -i tap-postgres pg_restore -U tap -d tap --clean --if-exists < ~/tap-backups/<file>.dump` |
| Health | `tap-health.timer` runs `deploy/ops/healthcheck.sh` every minute. It checks the API, console, database, Kubernetes node, KubeVirt, CloudNativePG, disk, backup freshness and every model server in the catalogue, writes `~/.local/state/tap/health.json`, and alerts when a check fails or recovers. |
| Alerts | Put `TAP_ALERT_WEBHOOK=<incoming webhook URL>` (Slack, Teams or Google Chat) in `~/.config/tap/alerts.env`. Without it, alerts go to the journal: `journalctl --user -u tap-health`. |
| Capacity | `TAP_CAPACITY_VCPU`, `TAP_CAPACITY_MEMORY_GB` and `TAP_CAPACITY_STORAGE_GB` (defaults 12, 24, 500) cap what TAP hands out across all tenants, because the node also serves models. Creating or starting something that would exceed them returns `409` with what is still free. Stopped VMs and hibernated databases free vCPU and memory, not their disks. `GET /v1/admin/capacity` shows the totals. |
| Rate limits | Each model API key may make `TAP_API_KEY_REQUESTS_PER_MINUTE` requests a minute (default 60). Beyond that it gets an OpenAI-style `429` with `Retry-After`. |

## Moving to another platform

1. Write `backend/catalog/<platform>.yaml` with the models served there and their upstream URLs.
2. Point `TAP_CATALOG_PATH` at it.
3. If the platform provides VMs and databases through its own API instead of Kubernetes, add an
   `Orchestrator` implementation and select it with `TAP_ORCHESTRATOR`.

Nothing else changes.
