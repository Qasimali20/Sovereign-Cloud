import Add from "@mui/icons-material/Add";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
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
import { useState, type FormEvent } from "react";

import { useAdjustBalance, useCreateCustomer, useCustomerBilling, useCustomers } from "../api/accounts";
import { useMe } from "../api/hooks";
import { useAccessRequestQueue, useHandleRequest } from "../api/security";
import type { CustomerOrganization } from "../api/types";
import { AuditTable } from "../components/AuditTable";
import { TemporaryPassword } from "../components/Password";
import { Loading, PageHeader, Panel } from "../components/ui";
import { formatDate, fullDateTime, relativeTime, rupees } from "../format";
import { serviceName } from "../services";

const ACTIVATION_STYLE: Record<string, { color: string; bg: string }> = {
  activated: { color: "#1b7a3d", bg: "#E4F6E8" },
  registered: { color: "#8a6d00", bg: "#FFF4D6" },
};

function CustomerBillingDialog({ org, onClose }: { org: CustomerOrganization; onClose: () => void }) {
  const { data: billing, isLoading } = useCustomerBilling(org.id);
  const adjust = useAdjustBalance(org.id);
  const [sign, setSign] = useState<"credit" | "debit">("credit");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const magnitude = Math.round(Number(amount) * 100);
  const paisa = sign === "debit" ? -magnitude : magnitude;
  const ready = magnitude > 0 && reason.trim().length > 0;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready)
      adjust.mutate(
        { amount_paisa: paisa, reason: reason.trim() },
        { onSuccess: () => { setAmount(""); setReason(""); } },
      );
  };

  return (
    <Dialog open onClose={adjust.isPending ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{org.name} — balance</DialogTitle>
      <DialogContent>
        {isLoading || !billing ? (
          <Loading />
        ) : (
          <>
            <Stack direction="row" sx={{ gap: 4, mb: 2, flexWrap: "wrap" }}>
              <Box>
                <Typography variant="caption" color="text.secondary">Customer ID</Typography>
                <Typography>{billing.customer_id ?? "—"}</Typography>
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary">Balance</Typography>
                <Typography sx={{ fontWeight: 700 }}>{billing.balance}</Typography>
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary">Trial remaining</Typography>
                <Typography>{rupees(billing.trial_remaining_paisa / 100)}</Typography>
              </Box>
            </Stack>

            <Box component="form" id="adjust-balance" onSubmit={submit}>
              {adjust.error && (
                <Alert severity="error" sx={{ mb: 2 }}>
                  {adjust.error.message}
                </Alert>
              )}
              <Stack direction="row" sx={{ gap: 1.5, alignItems: "flex-start", flexWrap: "wrap" }}>
                <TextField
                  select
                  size="small"
                  label="Type"
                  value={sign}
                  onChange={(e) => setSign(e.target.value as "credit" | "debit")}
                  sx={{ minWidth: 110 }}
                >
                  <MenuItem value="credit">Credit</MenuItem>
                  <MenuItem value="debit">Debit</MenuItem>
                </TextField>
                <TextField
                  label="Amount (Rs)"
                  type="number"
                  size="small"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  sx={{ width: 140 }}
                />
                <TextField
                  label="Reason"
                  size="small"
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  sx={{ flex: 1, minWidth: 180 }}
                />
              </Stack>
              <Button type="submit" variant="contained" sx={{ mt: 2 }} disabled={!ready || adjust.isPending}>
                {adjust.isPending ? "Applying…" : sign === "credit" ? "Add credit" : "Debit balance"}
              </Button>
            </Box>

            <Typography variant="subtitle2" sx={{ mt: 3, mb: 1 }}>
              Ledger
            </Typography>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Entry</TableCell>
                  <TableCell align="right">Amount</TableCell>
                  <TableCell>When</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {billing.ledger.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell>{l.label}</TableCell>
                    <TableCell align="right" sx={{ color: l.amount_paisa < 0 ? "error.main" : "success.main" }}>
                      {l.amount}
                    </TableCell>
                    <TableCell>{formatDate(l.created_at)}</TableCell>
                  </TableRow>
                ))}
                {billing.ledger.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={3}>
                      <Typography variant="body2" color="text.secondary">No ledger entries yet.</Typography>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={adjust.isPending}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}

const SHORT_NAME = /^[a-z0-9]([-a-z0-9]{0,30}[a-z0-9])?$/;
const EMPTY = { name: "", slug: "", admin_email: "", admin_name: "", project: "" };

function NewCustomerDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const create = useCreateCustomer();
  const [form, setForm] = useState(EMPTY);
  const set = (key: keyof typeof EMPTY) => (value: string) => setForm((f) => ({ ...f, [key]: value }));
  const slugOk = SHORT_NAME.test(form.slug);
  const projectOk = SHORT_NAME.test(form.project);
  const ready = form.name.trim() && slugOk && form.admin_email.trim() && form.admin_name.trim() && projectOk;

  const close = () => {
    setForm(EMPTY);
    create.reset();
    onClose();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready) create.mutate({ ...form, name: form.name.trim(), admin_email: form.admin_email.trim() });
  };
  const result = create.data;

  return (
    <Dialog open={open} onClose={create.isPending ? undefined : close} maxWidth="sm" fullWidth>
      <DialogTitle>{result ? `${result.name} is ready` : "New customer"}</DialogTitle>
      <DialogContent>
        {result ? (
          <>
            <Typography color="text.secondary" sx={{ mb: 2 }}>
              Organisation <b>{result.slug}</b> with project <b>{result.project}</b>. Send the first admin these
              sign-in details.
            </Typography>
            <TemporaryPassword login={result.admin.email} password={result.admin.temporary_password} />
          </>
        ) : (
          <Box component="form" id="new-customer" onSubmit={submit} sx={{ pt: 1 }}>
            {create.error && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {create.error.message}
              </Alert>
            )}
            <Stack sx={{ gap: 2 }}>
              <TextField label="Organisation name" required autoFocus value={form.name}
                onChange={(e) => {
                  const name = e.target.value;
                  setForm((f) => ({
                    ...f,
                    name,
                    // Suggest a short name until the operator edits it.
                    slug: f.slug && f.slug !== suggest(f.name) ? f.slug : suggest(name),
                  }));
                }} />
              <TextField label="Short name" required value={form.slug} autoCapitalize="none" spellCheck={false}
                onChange={(e) => set("slug")(e.target.value.toLowerCase())}
                error={form.slug.length > 0 && !slugOk}
                helperText="Lowercase letters, numbers and dashes. Used in resource names; cannot be changed." />
              <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: 2 }}>
                <TextField label="First admin: email or username" required fullWidth value={form.admin_email}
                  autoCapitalize="none" spellCheck={false} onChange={(e) => set("admin_email")(e.target.value)} />
                <TextField label="First admin: name" required fullWidth value={form.admin_name}
                  onChange={(e) => set("admin_name")(e.target.value)} />
              </Stack>
              <TextField label="First project" required value={form.project} autoCapitalize="none" spellCheck={false}
                onChange={(e) => set("project")(e.target.value.toLowerCase())}
                error={form.project.length > 0 && !projectOk}
                helperText="For example acme-prod" />
            </Stack>
          </Box>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        {result ? (
          <Button variant="contained" onClick={close}>
            Done
          </Button>
        ) : (
          <>
            <Button onClick={close} disabled={create.isPending}>
              Cancel
            </Button>
            <Button type="submit" form="new-customer" variant="contained" disabled={!ready || create.isPending}>
              {create.isPending ? "Creating…" : "Create customer"}
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
}

function AccessRequestQueue() {
  const { data, isLoading, error } = useAccessRequestQueue();
  const handle = useHandleRequest();
  // Open requests first, each group newest first (the API already sorts by date).
  const rows = [...(data ?? [])].sort((a, b) => Number(a.status === "handled") - Number(b.status === "handled"));
  const open = rows.filter((r) => r.status === "open").length;
  return (
    <Panel
      title={open ? `Access requests (${open} open)` : "Access requests"}
      subtitle="Customers asking for services that are not self-service yet. Follow up, then mark them handled."
    >
      {error && <Alert severity="error">{error.message}</Alert>}
      {handle.error && <Alert severity="error" sx={{ mb: 1 }}>{handle.error.message}</Alert>}
      {isLoading ? (
        <Loading />
      ) : rows.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          No requests yet.
        </Typography>
      ) : (
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Organisation</TableCell>
              <TableCell>Requested by</TableCell>
              <TableCell>Service</TableCell>
              <TableCell>Message</TableCell>
              <TableCell>When</TableCell>
              <TableCell align="right">Status</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id} hover sx={{ opacity: r.status === "handled" ? 0.6 : 1 }}>
                <TableCell sx={{ fontWeight: 500 }}>{r.organization}</TableCell>
                <TableCell sx={{ wordBreak: "break-all" }}>{r.requester}</TableCell>
                <TableCell>{serviceName(r.service)}</TableCell>
                <TableCell sx={{ maxWidth: 280, whiteSpace: "pre-wrap" }}>{r.message || "—"}</TableCell>
                <TableCell>
                  <Tooltip title={fullDateTime(r.created_at)}>
                    <span>{relativeTime(r.created_at)}</span>
                  </Tooltip>
                </TableCell>
                <TableCell align="right">
                  {r.status === "open" ? (
                    <Button size="small" variant="outlined" disabled={handle.isPending} onClick={() => handle.mutate(r.id)}>
                      Mark handled
                    </Button>
                  ) : (
                    <Chip size="small" label="Handled" />
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}

function suggest(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32).replace(/-+$/, "");
}

export function Customers() {
  const { data: me } = useMe();
  const allowed = Boolean(me?.is_platform_admin);
  const { data: customers, isLoading } = useCustomers(allowed);
  const [creating, setCreating] = useState(false);
  const [adjusting, setAdjusting] = useState<CustomerOrganization | null>(null);

  if (!me) return <Loading />;
  if (!allowed) return <PageHeader title="Customers" subtitle="Only TMC platform operators can manage customers." />;

  return (
    <>
      <PageHeader
        title="Customers"
        subtitle="Customer organisations on this platform. Each has its own users, projects, resources and bill."
        action={
          <Button variant="contained" startIcon={<Add />} onClick={() => setCreating(true)}>
            New customer
          </Button>
        }
      />
      <Panel>
        {isLoading || !customers ? (
          <Loading />
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Organisation</TableCell>
                <TableCell>Customer ID</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Balance</TableCell>
                <TableCell align="right">Users</TableCell>
                <TableCell align="right">Resources</TableCell>
                <TableCell align="right">Balance actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {customers.map((c) => {
                const s = ACTIVATION_STYLE[c.activation_status] ?? { color: "#8a8f8d", bg: "#EEF1F0" };
                return (
                  <TableRow key={c.id} hover>
                    <TableCell sx={{ fontWeight: 500 }}>
                      {c.name}
                      <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                        {c.slug}
                      </Typography>
                    </TableCell>
                    <TableCell>{c.customer_id ?? "—"}</TableCell>
                    <TableCell>
                      <Chip size="small" label={c.activation_status} sx={{ bgcolor: s.bg, color: s.color, fontWeight: 600 }} />
                    </TableCell>
                    <TableCell align="right">{rupees(c.balance_paisa / 100)}</TableCell>
                    <TableCell align="right">{c.users}</TableCell>
                    <TableCell align="right">{c.resources}</TableCell>
                    <TableCell align="right">
                      <Button size="small" onClick={() => setAdjusting(c)}>
                        Adjust / ledger
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Panel>
      <AccessRequestQueue />
      <Panel title="Activity" subtitle="Every organisation's sign-ins and changes, including failed sign-ins for unknown logins.">
        <AuditTable scope="admin" />
      </Panel>
      <NewCustomerDialog open={creating} onClose={() => setCreating(false)} />
      {adjusting && <CustomerBillingDialog org={adjusting} onClose={() => setAdjusting(null)} />}
    </>
  );
}
