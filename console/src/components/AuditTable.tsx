// The audit trail as a table: who did what, to what, from where. Shared by Organisation and Customers.

import FileDownloadOutlined from "@mui/icons-material/FileDownloadOutlined";
import {
  Alert,
  Box,
  Button,
  Chip,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useState } from "react";

import { type AuditFilters, type AuditScope, exportAuditCsv, useAudit } from "../api/security";
import { fullDateTime, relativeTime } from "../format";
import { serviceName } from "../services";
import { Loading } from "./ui";

// Action-prefix options for the filter. Values match on prefix, so "user" covers user.create, user.delete…
const ACTION_FILTERS: { value: string; label: string }[] = [
  { value: "", label: "All activity" },
  { value: "auth", label: "Sign-ins" },
  { value: "user", label: "Users" },
  { value: "project", label: "Projects" },
  { value: "organization", label: "Customers" },
  { value: "access_request", label: "Access requests" },
  { value: "order", label: "Orders" },
  { value: "payment", label: "Payments" },
  { value: "trial", label: "Trials" },
  { value: "vm", label: "VMs" },
  { value: "database", label: "Databases" },
  { value: "llm", label: "Model endpoints" },
];

const KIND_NAMES: Record<string, string> = { vm: "VM", database: "database", llm: "model endpoint" };

const ACTIONS: Record<string, string> = {
  "auth.login": "Signed in",
  "auth.login_failed": "Failed sign-in",
  "user.create": "Added user",
  "user.change_role": "Changed role of",
  "user.reset_password": "Reset password for",
  "user.change_password": "Changed own password",
  "user.delete": "Removed user",
  "project.create": "Created project",
  "project.delete": "Deleted project",
  "organization.create": "Created customer",
  "access_request.create": "Requested access to",
  "access_request.handle": "Handled access request for",
  "account.signup": "Account created",
  "account.email_verified": "Email verified",
  "account.password_reset_requested": "Password reset requested",
  "account.password_reset": "Password reset",
};

const VERBS: Record<string, string> = { create: "Created", delete: "Deleted", start: "Started", stop: "Stopped" };

/** "vm.create" -> "Created VM"; unknown actions fall back to the raw name so nothing is hidden. */
export function describeAction(action: string): string {
  if (ACTIONS[action]) return ACTIONS[action];
  const [kind = "", verb = ""] = action.split(".");
  const noun = KIND_NAMES[kind];
  const past = VERBS[verb];
  return noun && past ? `${past} ${noun}` : action;
}

function detailText(detail: Record<string, unknown>): string {
  return Object.entries(detail)
    .map(([k, v]) => `${k.replace(/_/g, " ")}: ${String(v)}`)
    .join(" · ");
}

export function AuditTable({ scope }: { scope: AuditScope }) {
  const [action, setAction] = useState("");
  const [actorDraft, setActorDraft] = useState("");
  const [actor, setActor] = useState(""); // applied on Enter/blur, so we don't refetch on every keystroke
  const filters: AuditFilters = { action: action || undefined, actor: actor || undefined };
  const audit = useAudit(scope, filters);
  const active = Boolean(action || actor);

  const applyActor = () => setActor(actorDraft.trim());
  const clear = () => {
    setAction("");
    setActorDraft("");
    setActor("");
  };

  const controls = (
    <Stack direction="row" sx={{ gap: 1.5, mb: 2, flexWrap: "wrap", alignItems: "center" }}>
      <TextField
        select
        size="small"
        label="Activity"
        value={action}
        onChange={(e) => setAction(e.target.value)}
        sx={{ minWidth: 180 }}
      >
        {ACTION_FILTERS.map((o) => (
          <MenuItem key={o.value} value={o.value}>
            {o.label}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        size="small"
        label="Who (email)"
        value={actorDraft}
        onChange={(e) => setActorDraft(e.target.value)}
        onBlur={applyActor}
        onKeyDown={(e) => e.key === "Enter" && applyActor()}
        sx={{ minWidth: 200 }}
      />
      {active && (
        <Button size="small" onClick={clear}>
          Clear
        </Button>
      )}
      <Box sx={{ flexGrow: 1 }} />
      <Button
        size="small"
        variant="outlined"
        startIcon={<FileDownloadOutlined />}
        onClick={() => void exportAuditCsv(scope, filters)}
      >
        Export CSV
      </Button>
    </Stack>
  );

  if (audit.isLoading) return <>{controls}<Loading /></>;
  if (audit.error) return <>{controls}<Alert severity="error">{audit.error.message}</Alert></>;
  const events = audit.data?.pages.flat() ?? [];
  if (events.length === 0) {
    return (
      <>
        {controls}
        <Typography color="text.secondary" variant="body2">
          {active ? "No activity matches these filters." : "No activity recorded yet."}
        </Typography>
      </>
    );
  }
  return (
    <>
      {controls}
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell sx={{ width: 120 }}>When</TableCell>
            <TableCell>Who</TableCell>
            <TableCell>What</TableCell>
            <TableCell>Target</TableCell>
            <TableCell sx={{ width: 130 }}>From</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {events.map((e) => {
            const failed = e.action === "auth.login_failed";
            const detail = detailText(e.detail);
            return (
              <TableRow key={e.id} hover>
                <TableCell>
                  <Tooltip title={fullDateTime(e.at)}>
                    <span>{relativeTime(e.at)}</span>
                  </Tooltip>
                </TableCell>
                <TableCell sx={{ wordBreak: "break-all" }}>{e.actor}</TableCell>
                <TableCell>
                  {failed ? (
                    <Chip size="small" color="warning" variant="outlined" label={describeAction(e.action)} />
                  ) : (
                    describeAction(e.action)
                  )}
                </TableCell>
                <TableCell>
                  <Tooltip title={detail} disableHoverListener={!detail}>
                    <span>{(e.action.startsWith("access_request.") ? serviceName(e.target) : e.target) || "—"}</span>
                  </Tooltip>
                </TableCell>
                <TableCell sx={{ fontFamily: "monospace", fontSize: 12.5 }}>{e.ip || "—"}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {audit.hasNextPage && (
        <Box sx={{ mt: 1.5, textAlign: "center" }}>
          <Button onClick={() => void audit.fetchNextPage()} disabled={audit.isFetchingNextPage}>
            {audit.isFetchingNextPage ? "Loading…" : "Load more"}
          </Button>
        </Box>
      )}
    </>
  );
}
