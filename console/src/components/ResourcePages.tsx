// List and detail scaffolding shared by VMs, databases and model endpoints.

import Add from "@mui/icons-material/Add";
import DeleteOutlined from "@mui/icons-material/DeleteOutlined";
import PlayArrow from "@mui/icons-material/PlayArrow";
import Stop from "@mui/icons-material/Stop";
import WarningAmberOutlined from "@mui/icons-material/WarningAmberOutlined";
import {
  Alert,
  Box,
  Button,
  Card,
  Link,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { useState, type ReactNode } from "react";
import { Link as RouterLink, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { ApiError } from "../api/client";
import { useLifecycle, useOperation, useResource, useResources } from "../api/hooks";
import type { Kind, Resource } from "../api/types";
import { dateTime } from "../format";
import { KINDS } from "../kinds";
import { useProjectId } from "../project";
import { PINNED } from "../services";
import { ConfirmDialog, EmptyState, Loading, OperationProgress, PageHeader, StatusChip } from "./ui";

function serviceIcon(kind: Kind) {
  const service = PINNED.find((s) => s.route === `/${KINDS[kind].path}`);
  return service ? <service.icon /> : null;
}

export function ResourceList({
  kind,
  columns,
}: {
  kind: Kind;
  columns: { label: string; value: (r: Resource) => ReactNode }[];
}) {
  const info = KINDS[kind];
  const project = useProjectId();
  const navigate = useNavigate();
  const { data, isLoading, error } = useResources(project, kind);
  const create = (
    <Button variant="contained" startIcon={<Add />} onClick={() => navigate(`/${info.path}/new`)}>
      {info.createLabel}
    </Button>
  );
  return (
    <>
      <PageHeader crumbs={[{ label: "Home", to: "/" }, { label: info.title }]} title={info.title} action={create} />
      {error && <Alert severity="error">{error.message}</Alert>}
      {isLoading ? (
        <Loading />
      ) : !data?.length ? (
        <Card>
          <EmptyState
            icon={serviceIcon(kind)}
            title={`No ${info.plural} yet`}
            body={`Create your first ${info.noun.toLowerCase()} to get started.`}
            action={create}
          />
        </Card>
      ) : (
        <Card>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Name</TableCell>
                <TableCell>Status</TableCell>
                {columns.map((c) => (
                  <TableCell key={c.label}>{c.label}</TableCell>
                ))}
                <TableCell>Created</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.map((r) => (
                <TableRow key={r.id} hover sx={{ cursor: "pointer" }} onClick={() => navigate(`/${info.path}/${r.id}`)}>
                  <TableCell>
                    <Link component={RouterLink} to={`/${info.path}/${r.id}`} underline="hover" sx={{ fontWeight: 600 }}>
                      {r.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <StatusChip status={r.status} />
                  </TableCell>
                  {columns.map((c) => (
                    <TableCell key={c.label}>{c.value(r)}</TableCell>
                  ))}
                  <TableCell>{dateTime(r.created_at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </>
  );
}

function NotFound({ kind }: { kind: Kind }) {
  const info = KINDS[kind];
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Home", to: "/" }, { label: info.title, to: `/${info.path}` }, { label: "Not found" }]}
        title={`${info.noun} not found`}
      />
      <Alert severity="warning" icon={<WarningAmberOutlined />} sx={{ mb: 2, maxWidth: 720 }}>
        This {info.noun === "VM" ? "VM" : info.noun.toLowerCase()} doesn't exist, or it belongs to another tenant and
        isn't accessible from this project.
      </Alert>
      <Link component={RouterLink} to={`/${info.path}`} underline="hover">
        Back to {info.title}
      </Link>
    </>
  );
}

/** Loads one resource, shows its header, operation progress and lifecycle actions, and renders the body. */
export function ResourceDetail({
  kind,
  canStop = true,
  children,
}: {
  kind: Kind;
  canStop?: boolean;
  children: (resource: Resource) => ReactNode;
}) {
  const info = KINDS[kind];
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const project = useProjectId();
  const navigate = useNavigate();
  const { data: resource, error, isLoading } = useResource(project, kind, id);
  const running = resource?.operation?.status === "running" ? resource.operation.id : undefined;
  const { data: operation } = useOperation(project, kind, params.get("op") ?? running);
  const { setRunning, remove } = useLifecycle(project, kind, id);
  const [confirm, setConfirm] = useState(false);

  const notFound = error instanceof ApiError && error.status === 404;
  if (notFound) return <NotFound kind={kind} />;
  if (isLoading || !resource) return error ? <Alert severity="error">{error.message}</Alert> : <Loading />;

  const op = operation ?? resource.operation ?? undefined;
  const busy = setRunning.isPending || remove.isPending;
  const actionError = setRunning.error ?? remove.error;

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Home", to: "/" }, { label: info.title, to: `/${info.path}` }, { label: resource.name }]}
        title={resource.name}
        action={<StatusChip status={resource.status} />}
      />
      {op && op.status !== "succeeded" && <OperationProgress operation={op} detail={resource.status_detail} />}
      {resource.status === "error" && resource.status_detail && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {resource.status_detail}
        </Alert>
      )}
      {actionError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {actionError.message}
        </Alert>
      )}
      {children(resource)}
      <Stack direction="row" sx={{ gap: 1, mt: 1 }}>
        {canStop && resource.status === "running" && (
          <Button startIcon={<Stop />} disabled={busy} onClick={() => setRunning.mutate(false)}>
            Stop
          </Button>
        )}
        {canStop && resource.status === "stopped" && (
          <Button startIcon={<PlayArrow />} disabled={busy} onClick={() => setRunning.mutate(true)}>
            Start
          </Button>
        )}
        <Button color="error" startIcon={<DeleteOutlined />} disabled={busy} onClick={() => setConfirm(true)}>
          Delete
        </Button>
      </Stack>
      <ConfirmDialog
        open={confirm}
        title={`Delete ${resource.name}?`}
        body={
          <Box>
            This permanently deletes the {info.noun === "VM" ? "VM" : info.noun.toLowerCase()} and everything on it.
            {kind === "llm" && " Its API key stops working immediately."} This cannot be undone.
          </Box>
        }
        confirmLabel="Delete"
        busy={remove.isPending}
        onClose={() => setConfirm(false)}
        onConfirm={() => remove.mutate(undefined, { onSuccess: () => navigate(`/${info.path}`) })}
      />
    </>
  );
}

export function ConnectionPending({ resource }: { resource: Resource }) {
  return (
    <Typography color="text.secondary" variant="body2">
      {resource.status === "error"
        ? "No connection details: the resource failed to start."
        : `Connection details appear once the ${resource.kind === "vm" ? "VM" : resource.kind === "llm" ? "model" : "database"} is running.`}
    </Typography>
  );
}
