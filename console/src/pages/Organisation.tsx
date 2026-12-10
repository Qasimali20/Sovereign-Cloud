import Add from "@mui/icons-material/Add";
import DeleteOutlined from "@mui/icons-material/DeleteOutlined";
import LockResetOutlined from "@mui/icons-material/LockResetOutlined";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Select,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useEffect, useState, type FormEvent } from "react";

import { useOrgUsers, useProjectActions, useUserActions } from "../api/accounts";
import { useMe } from "../api/hooks";
import { ApiError } from "../api/client";
import {
  type Invitation,
  useInvitations,
  useInvite,
  useResendInvite,
  useRevokeInvite,
} from "../api/invitations";
import type { OrgUser } from "../api/types";
import { AuditTable } from "../components/AuditTable";
import { TemporaryPassword } from "../components/Password";
import { ConfirmDialog, Loading, PageHeader, Panel } from "../components/ui";
import { formatDate, rupees } from "../format";
import { useProject } from "../project";

const PROJECT_NAME = /^[a-z0-9]([-a-z0-9]{0,30}[a-z0-9])?$/;

function AddUserDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { create } = useUserActions();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState("member");
  const [allocation, setAllocation] = useState(""); // Rs; blank = no cap
  const close = () => {
    setEmail("");
    setName("");
    setRole("member");
    setAllocation("");
    create.reset();
    onClose();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const allocation_paisa =
      role === "member" && allocation.trim() ? Math.round(Number(allocation) * 100) : null;
    create.mutate({ email: email.trim(), name: name.trim(), role, allocation_paisa });
  };
  const result = create.data;
  return (
    <Dialog open={open} onClose={create.isPending ? undefined : close} maxWidth="xs" fullWidth>
      <DialogTitle>{result ? "User added" : "Add user"}</DialogTitle>
      <DialogContent>
        {result ? (
          <TemporaryPassword login={result.email} password={result.temporary_password} />
        ) : (
          <Box component="form" id="add-user" onSubmit={submit} sx={{ pt: 1 }}>
            {create.error && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {create.error.message}
              </Alert>
            )}
            <Stack sx={{ gap: 2 }}>
              <TextField label="Email or username" required autoFocus value={email}
                onChange={(e) => setEmail(e.target.value)} autoCapitalize="none" spellCheck={false}
                helperText="An email address, or a username of lowercase letters, numbers, . _ -" />
              <TextField label="Name" required value={name} onChange={(e) => setName(e.target.value)} />
              <TextField select label="Role" value={role} onChange={(e) => setRole(e.target.value)}
                helperText="Admins manage users and projects; members use the console.">
                <MenuItem value="member">Member</MenuItem>
                <MenuItem value="admin">Admin</MenuItem>
              </TextField>
              {role === "member" && (
                <TextField label="Spend allocation (Rs, optional)" type="number" value={allocation}
                  onChange={(e) => setAllocation(e.target.value)}
                  helperText="A budget this member can spend. Leave blank for no cap (full organisation balance)." />
              )}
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
            <Button type="submit" form="add-user" variant="contained" disabled={create.isPending || !email || !name}>
              {create.isPending ? "Adding…" : "Add user"}
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
}

/** Set or clear a member's spend allocation (budget). */
function AllocationDialog({ user, onClose }: { user: OrgUser | null; onClose: () => void }) {
  const { setAllocation } = useUserActions();
  const [value, setValue] = useState("");
  useEffect(() => {
    if (user) setValue(user.allocation_paisa == null ? "" : String(user.allocation_paisa / 100));
  }, [user]);
  const save = (allocation_paisa: number | null) => {
    if (!user) return;
    setAllocation.mutate({ id: user.id, allocation_paisa }, { onSuccess: onClose });
  };
  return (
    <Dialog open={Boolean(user)} onClose={setAllocation.isPending ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Spend allocation</DialogTitle>
      <DialogContent>
        {setAllocation.error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {setAllocation.error.message}
          </Alert>
        )}
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {user?.email} can spend up to this budget. Their console shows only this allocation, and their
          metered calls stop once it is used up.
        </Typography>
        <TextField
          fullWidth
          type="number"
          label="Allocation (Rs)"
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          helperText="Leave blank and choose “No cap” to remove the limit."
        />
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={setAllocation.isPending}>
          Cancel
        </Button>
        <Button color="inherit" disabled={setAllocation.isPending} onClick={() => save(null)}>
          No cap
        </Button>
        <Button
          variant="contained"
          disabled={setAllocation.isPending || !value.trim() || Number(value) < 0}
          onClick={() => save(Math.round(Number(value) * 100))}
        >
          {setAllocation.isPending ? "Saving…" : "Set budget"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function Users() {
  const { data: me } = useMe();
  const { data: users, isLoading } = useOrgUsers();
  const actions = useUserActions();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<OrgUser | null>(null);
  // The user being reset stays set until the dialog has finished closing, so its contents do not blank out.
  const [resetting, setResetting] = useState<OrgUser | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [allocating, setAllocating] = useState<OrgUser | null>(null);
  const reset = actions.resetPassword;
  const error =
    actions.setRole.error ?? actions.remove.error ?? actions.setFinance.error ?? actions.setAllocation.error;
  // Only TMC platform admins can assign the finance team (payment-verification queue), and the control is
  // only meaningful within the TMC organisation. Hidden for ordinary customer organisations.
  const showFinance = Boolean(me?.is_platform_admin);

  return (
    <Panel
      title="Users"
      subtitle="People who can sign in to your organisation's console."
      action={
        <Button variant="contained" startIcon={<Add />} onClick={() => setAdding(true)}>
          Add user
        </Button>
      }
    >
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error.message}
        </Alert>
      )}
      {isLoading || !users ? (
        <Loading />
      ) : (
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Username</TableCell>
              <TableCell>Name</TableCell>
              <TableCell>Role</TableCell>
              <TableCell>Allocation</TableCell>
              {showFinance && <TableCell align="center">Finance</TableCell>}
              <TableCell>Added</TableCell>
              <TableCell align="right">Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {users.map((u) => {
              const self = u.id === me?.id;
              return (
                <TableRow key={u.id} hover>
                  <TableCell>
                    {u.email}
                    {self && <Chip label="you" size="small" sx={{ ml: 1 }} />}
                    {u.must_change_password && (
                      <Chip label="temporary password" size="small" color="warning" variant="outlined" sx={{ ml: 1 }} />
                    )}
                  </TableCell>
                  <TableCell>{u.name}</TableCell>
                  <TableCell>
                    <Select size="small" value={u.role} variant="standard" disableUnderline
                      disabled={actions.setRole.isPending}
                      onChange={(e) => actions.setRole.mutate({ id: u.id, role: e.target.value })}>
                      <MenuItem value="member">Member</MenuItem>
                      <MenuItem value="admin">Admin</MenuItem>
                    </Select>
                  </TableCell>
                  <TableCell>
                    {u.role === "member" ? (
                      <Button size="small" variant="text" onClick={() => setAllocating(u)}
                        sx={{ textTransform: "none", minWidth: 0, p: 0.25 }}>
                        {u.allocation_paisa == null ? "No cap" : rupees(u.allocation_paisa / 100)}
                      </Button>
                    ) : (
                      <Typography variant="body2" color="text.secondary">—</Typography>
                    )}
                  </TableCell>
                  {showFinance && (
                    <TableCell align="center">
                      <Switch
                        size="small"
                        checked={u.is_finance}
                        disabled={actions.setFinance.isPending}
                        slotProps={{ input: { "aria-label": `Finance team: ${u.email}` } }}
                        onChange={(e) => actions.setFinance.mutate({ id: u.id, is_finance: e.target.checked })}
                      />
                    </TableCell>
                  )}
                  <TableCell>{formatDate(u.created_at)}</TableCell>
                  <TableCell align="right">
                    <Tooltip title="Reset password">
                      <span>
                        <IconButton size="small" aria-label={`Reset password for ${u.email}`} disabled={self}
                          onClick={() => {
                            reset.reset();
                            setResetting(u);
                            setResetOpen(true);
                          }}>
                          <LockResetOutlined fontSize="small" />
                        </IconButton>
                      </span>
                    </Tooltip>
                    <Tooltip title={self ? "You cannot remove yourself" : "Remove user"}>
                      <span>
                        <IconButton size="small" aria-label={`Remove ${u.email}`} disabled={self}
                          onClick={() => setRemoving(u)}>
                          <DeleteOutlined fontSize="small" />
                        </IconButton>
                      </span>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
      <AddUserDialog open={adding} onClose={() => setAdding(false)} />
      <AllocationDialog user={allocating} onClose={() => setAllocating(null)} />
      <ConfirmDialog
        open={Boolean(removing)}
        title="Remove user?"
        body={`${removing?.email} will no longer be able to sign in.`}
        confirmLabel="Remove"
        busy={actions.remove.isPending}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && actions.remove.mutate(removing.id, { onSettled: () => setRemoving(null) })}
      />
      <Dialog open={resetOpen} onClose={reset.isPending ? undefined : () => setResetOpen(false)}
        maxWidth="xs" fullWidth slotProps={{ transition: { onExited: () => setResetting(null) } }}>
        <DialogTitle>Reset password</DialogTitle>
        <DialogContent>
          {reset.data ? (
            <TemporaryPassword login={resetting?.email ?? ""} password={reset.data.temporary_password} />
          ) : (
            <>
              {reset.error && (
                <Alert severity="error" sx={{ mb: 2 }}>
                  {reset.error.message}
                </Alert>
              )}
              {resetting?.email} will be signed out everywhere and get a temporary password to replace at the next
              sign-in.
            </>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          {reset.data ? (
            <Button variant="contained" onClick={() => setResetOpen(false)}>
              Done
            </Button>
          ) : (
            <>
              <Button onClick={() => setResetOpen(false)} disabled={reset.isPending}>
                Cancel
              </Button>
              <Button variant="contained" disabled={reset.isPending}
                onClick={() => resetting && reset.mutate(resetting.id)}>
                {reset.isPending ? "Resetting…" : "Reset password"}
              </Button>
            </>
          )}
        </DialogActions>
      </Dialog>
    </Panel>
  );
}

function Projects() {
  const { projects, project: current } = useProject();
  const actions = useProjectActions();
  const [name, setName] = useState("");
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null);
  const valid = PROJECT_NAME.test(name);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (valid) actions.create.mutate(name, { onSuccess: () => setName("") });
  };

  return (
    <Panel title="Projects" subtitle="Each project has its own resources, quotas and bill.">
      {(actions.create.error ?? actions.remove.error) && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => {
          actions.create.reset();
          actions.remove.reset();
        }}>
          {(actions.create.error ?? actions.remove.error)?.message}
        </Alert>
      )}
      <Table size="small" sx={{ mb: 2 }}>
        <TableHead>
          <TableRow>
            <TableCell>Name</TableCell>
            <TableCell>Created</TableCell>
            <TableCell align="right">Actions</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {projects.map((p) => (
            <TableRow key={p.id} hover>
              <TableCell>
                {p.name}
                {p.id === current?.id && <Chip label="selected" size="small" sx={{ ml: 1 }} />}
              </TableCell>
              <TableCell>{formatDate(p.created_at)}</TableCell>
              <TableCell align="right">
                <Tooltip title="Delete project">
                  <IconButton size="small" aria-label={`Delete project ${p.name}`}
                    onClick={() => {
                      actions.remove.reset();
                      setRemoving(p);
                    }}>
                    <DeleteOutlined fontSize="small" />
                  </IconButton>
                </Tooltip>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Stack component="form" onSubmit={submit} direction="row" sx={{ gap: 1, alignItems: "flex-start" }}>
        <TextField size="small" label="New project name" value={name} autoCapitalize="none" spellCheck={false}
          onChange={(e) => setName(e.target.value.toLowerCase())}
          error={name.length > 0 && !valid}
          helperText="Lowercase letters, numbers and dashes" sx={{ width: 300 }} />
        <Button type="submit" variant="outlined" startIcon={<Add />} disabled={!valid || actions.create.isPending}
          sx={{ mt: 0.25 }}>
          Create project
        </Button>
      </Stack>
      <ConfirmDialog
        open={Boolean(removing)}
        title={`Delete project ${removing?.name}?`}
        body="A project can only be deleted once its VMs, databases and model endpoints are gone."
        confirmLabel="Delete"
        busy={actions.remove.isPending}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && actions.remove.mutate(removing.id, { onSettled: () => setRemoving(null) })}
      />
    </Panel>
  );
}

const INVITE_STATUS: Record<Invitation["status"], { color: string; bg: string }> = {
  pending: { color: "#8a6d00", bg: "#FFF4D6" },
  accepted: { color: "#1b7a3d", bg: "#E4F6E8" },
  expired: { color: "#8a8f8d", bg: "#EEF1F0" },
};

function Invitations() {
  const { data: invites, isLoading } = useInvitations();
  const invite = useInvite();
  const resend = useResendInvite();
  const revoke = useRevokeInvite();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"member" | "admin">("member");

  const send = (event: FormEvent) => {
    event.preventDefault();
    if (email.trim()) invite.mutate({ email: email.trim(), role }, { onSuccess: () => setEmail("") });
  };

  return (
    <Panel
      title="Invite colleagues"
      subtitle="Invited colleagues join this same account and Customer ID, so they don't open a separate one."
    >
      {(invite.error || resend.error || revoke.error) && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {[invite.error, resend.error, revoke.error].map((e) => (e instanceof ApiError ? e.message : null)).find(Boolean) ??
            "Something went wrong."}
        </Alert>
      )}
      {invite.data?.invitation_link && (
        <Alert severity="info" sx={{ mb: 2, wordBreak: "break-all" }}>
          Development mode: share this invite link — {invite.data.invitation_link}
        </Alert>
      )}
      <Box component="form" onSubmit={send}>
        <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: 1.5, alignItems: "flex-start" }}>
          <TextField
            fullWidth
            size="small"
            type="email"
            label="Colleague's work email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Select size="small" value={role} onChange={(e) => setRole(e.target.value as "member" | "admin")}
            sx={{ minWidth: 130 }}>
            <MenuItem value="member">Member</MenuItem>
            <MenuItem value="admin">Admin</MenuItem>
          </Select>
          <Button type="submit" variant="contained" disabled={invite.isPending || !email.trim()}
            sx={{ whiteSpace: "nowrap" }}>
            {invite.isPending ? "Sending…" : "Send invite"}
          </Button>
        </Stack>
      </Box>

      {isLoading ? (
        <Loading />
      ) : invites && invites.length > 0 ? (
        <Table size="small" sx={{ mt: 2 }}>
          <TableHead>
            <TableRow>
              <TableCell>Email</TableCell>
              <TableCell>Role</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Expires</TableCell>
              <TableCell align="right">Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {invites.map((inv) => {
              const s = INVITE_STATUS[inv.status];
              return (
                <TableRow key={inv.id} hover>
                  <TableCell>{inv.email}</TableCell>
                  <TableCell>{inv.role}</TableCell>
                  <TableCell>
                    <Chip size="small" label={inv.status} sx={{ bgcolor: s.bg, color: s.color, fontWeight: 600 }} />
                  </TableCell>
                  <TableCell>{formatDate(inv.expires_at)}</TableCell>
                  <TableCell align="right">
                    {inv.status !== "accepted" && (
                      <>
                        <Button size="small" disabled={resend.isPending} onClick={() => resend.mutate(inv.id)}>
                          Resend
                        </Button>
                        <Tooltip title="Revoke invitation">
                          <IconButton size="small" color="error" aria-label="Revoke invitation"
                            disabled={revoke.isPending} onClick={() => revoke.mutate(inv.id)}>
                            <DeleteOutlined fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      ) : (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
          No invitations yet.
        </Typography>
      )}
    </Panel>
  );
}

export function Organisation() {
  const { data: me } = useMe();
  if (!me) return <Loading />;
  if (me.role !== "admin") {
    return <PageHeader title="Organisation" subtitle="Only organisation admins can manage users and projects." />;
  }
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Home", to: "/" }, { label: "Organisation" }]}
        title="Organisation"
        subtitle={`Users, projects and activity of ${me.organization.name}.`}
      />
      <Users />
      <Invitations />
      <Projects />
      <Panel title="Activity" subtitle="Sign-ins and every change to users, projects and resources, newest first.">
        <AuditTable scope="org" />
      </Panel>
    </>
  );
}
