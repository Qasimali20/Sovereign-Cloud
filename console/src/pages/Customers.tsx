import Add from "@mui/icons-material/Add";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { useState, type FormEvent } from "react";

import { useCreateCustomer, useCustomers } from "../api/accounts";
import { useMe } from "../api/hooks";
import { TemporaryPassword } from "../components/Password";
import { Loading, PageHeader, Panel } from "../components/ui";
import { formatDate } from "../format";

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

function suggest(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32).replace(/-+$/, "");
}

export function Customers() {
  const { data: me } = useMe();
  const allowed = Boolean(me?.is_platform_admin);
  const { data: customers, isLoading } = useCustomers(allowed);
  const [creating, setCreating] = useState(false);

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
                <TableCell>Short name</TableCell>
                <TableCell align="right">Users</TableCell>
                <TableCell align="right">Projects</TableCell>
                <TableCell align="right">Live resources</TableCell>
                <TableCell>Created</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {customers.map((c) => (
                <TableRow key={c.id} hover>
                  <TableCell sx={{ fontWeight: 500 }}>{c.name}</TableCell>
                  <TableCell>{c.slug}</TableCell>
                  <TableCell align="right">{c.users}</TableCell>
                  <TableCell align="right">{c.projects}</TableCell>
                  <TableCell align="right">{c.resources}</TableCell>
                  <TableCell>{formatDate(c.created_at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      <NewCustomerDialog open={creating} onClose={() => setCreating(false)} />
    </>
  );
}
