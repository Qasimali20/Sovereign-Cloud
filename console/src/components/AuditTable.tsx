// The audit trail as a table: who did what, to what, from where. Shared by Organisation and Customers.

import { Alert, Box, Button, Chip, Table, TableBody, TableCell, TableHead, TableRow, Tooltip, Typography } from "@mui/material";

import { useAudit, type AuditScope } from "../api/security";
import { fullDateTime, relativeTime } from "../format";
import { serviceName } from "../services";
import { Loading } from "./ui";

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
  const audit = useAudit(scope);
  if (audit.isLoading) return <Loading />;
  if (audit.error) return <Alert severity="error">{audit.error.message}</Alert>;
  const events = audit.data?.pages.flat() ?? [];
  if (events.length === 0) {
    return (
      <Typography color="text.secondary" variant="body2">
        No activity recorded yet.
      </Typography>
    );
  }
  return (
    <>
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
