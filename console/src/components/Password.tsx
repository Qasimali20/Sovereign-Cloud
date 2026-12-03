import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from "@mui/material";
import { useState, type FormEvent } from "react";

import { useChangePassword } from "../api/accounts";
import { signOut } from "../api/client";
import { brand } from "../theme";
import { TmcLogo } from "./Brand";
import { CopyField } from "./ui";

// Mirrors backend/app/passwords.py: the API applies the full policy and explains any rejection.
const MIN = 10;
const RULE = "At least 10 characters. Avoid common passwords and your username or organisation name.";

/** Current, new and confirm fields. Calls onDone after the password has changed. */
function PasswordFields({ onDone, onCancel, submitLabel }: { onDone: () => void; onCancel?: () => void; submitLabel: string }) {
  const change = useChangePassword();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const tooShort = next.length > 0 && next.length < MIN;
  const mismatch = confirm.length > 0 && confirm !== next;
  const ready = current.length > 0 && next.length >= MIN && confirm === next;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    change.mutate({ current_password: current, new_password: next }, { onSuccess: onDone });
  };

  return (
    <Box component="form" onSubmit={submit}>
      {change.error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {change.error.message}
        </Alert>
      )}
      <Stack sx={{ gap: 2 }}>
        <TextField label="Current password" type="password" autoComplete="current-password" required autoFocus
          value={current} onChange={(e) => setCurrent(e.target.value)} />
        <TextField label="New password" type="password" autoComplete="new-password" required
          value={next} onChange={(e) => setNext(e.target.value)}
          error={tooShort} helperText={tooShort ? `${MIN - next.length} more characters needed. ${RULE}` : RULE} />
        <TextField label="Confirm new password" type="password" autoComplete="new-password" required
          value={confirm} onChange={(e) => setConfirm(e.target.value)}
          error={mismatch} helperText={mismatch ? "The passwords do not match" : " "} />
      </Stack>
      <Stack direction="row" sx={{ justifyContent: "flex-end", gap: 1, mt: 1 }}>
        {onCancel && (
          <Button onClick={onCancel} disabled={change.isPending}>
            Cancel
          </Button>
        )}
        <Button type="submit" variant="contained" disabled={!ready || change.isPending}>
          {change.isPending ? "Saving…" : submitLabel}
        </Button>
      </Stack>
    </Box>
  );
}

/** Shown instead of the console when someone else chose this user's password. */
export function ForcedPasswordChange({ onDone }: { onDone: () => void }) {
  return (
    <Stack sx={{ minHeight: "100vh", alignItems: "center", justifyContent: "center", px: 3, bgcolor: brand.greenTint }}>
      <Box sx={{ width: "100%", maxWidth: 400, bgcolor: brand.surface, border: `1px solid ${brand.line}`, borderRadius: 2, p: 4 }}>
        <Box sx={{ mb: 3 }}>
          <TmcLogo height={26} />
        </Box>
        <Typography variant="h5" sx={{ mb: 0.5 }}>
          Choose a new password
        </Typography>
        <Typography color="text.secondary" sx={{ mb: 3 }}>
          Your password was set by an administrator. Choose your own to continue.
        </Typography>
        <PasswordFields onDone={onDone} submitLabel="Save and continue" />
        <Button size="small" onClick={signOut} sx={{ mt: 2 }}>
          Sign out
        </Button>
      </Box>
    </Stack>
  );
}

export function ChangePasswordDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [done, setDone] = useState(false);
  const close = () => {
    setDone(false);
    onClose();
  };
  return (
    <Dialog open={open} onClose={close} maxWidth="xs" fullWidth>
      <DialogTitle>Change password</DialogTitle>
      <DialogContent>
        {done ? (
          <Alert severity="success">Password changed. Your other sessions have been signed out.</Alert>
        ) : (
          <Box sx={{ pt: 1 }}>
            <PasswordFields onDone={() => setDone(true)} onCancel={close} submitLabel="Change password" />
          </Box>
        )}
      </DialogContent>
      {done && (
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button variant="contained" onClick={close}>
            Done
          </Button>
        </DialogActions>
      )}
    </Dialog>
  );
}

/** A generated password, displayed exactly once. */
export function TemporaryPassword({ login, password }: { login: string; password: string }) {
  return (
    <Box>
      <Alert severity="warning" sx={{ mb: 2 }}>
        This password is shown once. Copy it now and send it to the user securely; they will choose their own at
        first sign-in.
      </Alert>
      <CopyField label="Username" value={login} />
      <CopyField label="Temporary password" value={password} />
    </Box>
  );
}
