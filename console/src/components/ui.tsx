// Small shared building blocks used across pages.

import CheckCircle from "@mui/icons-material/CheckCircle";
import ContentCopyOutlined from "@mui/icons-material/ContentCopyOutlined";
import ErrorOutlined from "@mui/icons-material/ErrorOutlined";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";
import {
  Alert,
  Box,
  Breadcrumbs,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  InputAdornment,
  LinearProgress,
  Link,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useEffect, useState, type ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";

import type { Operation, ResourceStatus } from "../api/types";
import { brand } from "../theme";

export function PageHeader({
  crumbs,
  title,
  action,
  subtitle,
}: {
  crumbs?: { label: string; to?: string }[];
  title: ReactNode;
  action?: ReactNode;
  subtitle?: ReactNode;
}) {
  // Give each page its own tab title, e.g. "Billing | TAP Console".
  useEffect(() => {
    if (typeof title === "string") document.title = `${title} | TAP Console`;
  }, [title]);
  return (
    <Box sx={{ mb: 3 }}>
      {crumbs && (
        <Breadcrumbs sx={{ fontSize: 13, mb: 0.5 }}>
          {crumbs.map((c) =>
            c.to ? (
              <Link key={c.label} component={RouterLink} to={c.to} underline="hover" color="text.secondary">
                {c.label}
              </Link>
            ) : (
              <Typography key={c.label} sx={{ fontSize: 13 }} color="text.secondary">
                {c.label}
              </Typography>
            ),
          )}
        </Breadcrumbs>
      )}
      <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 2 }}>
        <Typography variant="h1" component="h1">
          {title}
        </Typography>
        {action}
      </Stack>
      {subtitle && (
        <Typography color="text.secondary" sx={{ mt: 0.5 }}>
          {subtitle}
        </Typography>
      )}
    </Box>
  );
}

export function Panel({
  title,
  subtitle,
  action,
  children,
  sx,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  sx?: object;
}) {
  return (
    <Card sx={{ mb: 2, ...sx }}>
      <CardContent sx={{ p: 2.5, "&:last-child": { pb: 2.5 } }}>
        {(title || action) && (
          <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "flex-start", mb: 2.5 }}>
            <Box>
              {title && <Typography variant="h6">{title}</Typography>}
              {subtitle && (
                <Typography variant="body2" color="text.secondary">
                  {subtitle}
                </Typography>
              )}
            </Box>
            {action}
          </Stack>
        )}
        {children}
      </CardContent>
    </Card>
  );
}

const STATUS: Record<ResourceStatus, { label: string; color: string; bg: string }> = {
  running: { label: "Running", color: brand.okText, bg: brand.greenSoft },
  provisioning: { label: "Provisioning", color: brand.warnText, bg: brand.warnBg },
  stopping: { label: "Stopping", color: brand.warnText, bg: brand.warnBg },
  stopped: { label: "Stopped", color: brand.inkSoft, bg: brand.muted },
  error: { label: "Error", color: brand.errText, bg: brand.errBg },
  deleted: { label: "Deleted", color: brand.inkSoft, bg: brand.muted },
};

export function StatusChip({ status }: { status: ResourceStatus }) {
  const s = STATUS[status];
  const busy = status === "provisioning" || status === "stopping";
  const icon = busy ? (
    <CircularProgress size={12} sx={{ color: s.color }} />
  ) : status === "error" ? (
    <ErrorOutlined sx={{ fontSize: 14 }} />
  ) : status === "running" ? (
    <CheckCircle sx={{ fontSize: 14 }} />
  ) : undefined;
  return (
    <Chip
      size="small"
      icon={icon}
      label={s.label}
      sx={{ bgcolor: s.bg, color: s.color, "& .MuiChip-icon": { color: s.color }, border: `1px solid ${s.color}33` }}
    />
  );
}

export function OperationProgress({ operation, detail }: { operation: Operation; detail?: string }) {
  if (operation.status === "succeeded") return null;
  if (operation.status === "failed") {
    return (
      <Alert severity="error" sx={{ mb: 2 }}>
        {operation.action === "create" ? "Provisioning failed" : "Operation failed"}: {operation.error}
      </Alert>
    );
  }
  return (
    <Card sx={{ mb: 2, bgcolor: brand.greenTint }}>
      <CardContent sx={{ py: 1.5, "&:last-child": { pb: 1.5 } }}>
        <Typography variant="body2" sx={{ mb: 1, fontWeight: 600 }}>
          Provisioning… {detail ? <Box component="span" sx={{ fontWeight: 400 }}>({detail})</Box> : null}
        </Typography>
        <LinearProgress sx={{ height: 6, borderRadius: 3 }} />
      </CardContent>
    </Card>
  );
}

export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Clipboard API needs a secure context; fall back to a hidden textarea.
      const area = document.createElement("textarea");
      area.value = value;
      document.body.append(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };
  return (
    <Tooltip title={copied ? "Copied" : label}>
      <IconButton size="small" onClick={copy} aria-label={label}>
        {copied ? <CheckCircle fontSize="small" color="primary" /> : <ContentCopyOutlined fontSize="small" />}
      </IconButton>
    </Tooltip>
  );
}

/** A read-only field with copy, and show/hide for secrets. */
export function CopyField({ label, value, secret = false }: { label: string; value: string; secret?: boolean }) {
  const [shown, setShown] = useState(!secret);
  return (
    <TextField
      label={label}
      value={shown ? value : "•".repeat(Math.min(28, value.length))}
      fullWidth
      sx={{ mb: 1.5, "& input": { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 13 } }}
      slotProps={{
        input: {
          readOnly: true,
          endAdornment: (
            <InputAdornment position="end">
              {secret && (
                <Button size="small" onClick={() => setShown((s) => !s)} sx={{ minWidth: 0, mr: 0.5 }}
                  startIcon={shown ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}>
                  {shown ? "Hide" : "Show"}
                </Button>
              )}
              <CopyButton value={value} label={`Copy ${label.toLowerCase()}`} />
            </InputAdornment>
          ),
        },
        inputLabel: { shrink: true },
      }}
    />
  );
}

export function KeyValues({ items }: { items: [string, ReactNode][] }) {
  return (
    <Stack direction="row" sx={{ flexWrap: "wrap", columnGap: 5, rowGap: 1.5 }}>
      {items.map(([k, v]) => (
        <Box key={k}>
          <Typography variant="caption" color="text.secondary">
            {k}
          </Typography>
          <Typography sx={{ fontWeight: 500 }}>{v}</Typography>
        </Box>
      ))}
    </Stack>
  );
}

export function CodeBlock({ code }: { code: string }) {
  return (
    <Box sx={{ position: "relative", bgcolor: brand.codeBg, color: brand.codeText, borderRadius: 1.5, p: 1.5, pr: 5 }}>
      <Box component="pre" sx={{ m: 0, fontSize: 12, lineHeight: 1.6, overflowX: "auto", fontFamily: "ui-monospace, Menlo, monospace" }}>
        {code}
      </Box>
      <Box sx={{ position: "absolute", top: 6, right: 6, "& .MuiIconButton-root": { color: brand.codeText } }}>
        <CopyButton value={code} />
      </Box>
    </Box>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <Stack sx={{ alignItems: "center", textAlign: "center", py: 8, gap: 1 }}>
      <Box sx={{ color: brand.inkSoft, opacity: 0.7, "& svg": { fontSize: 40 } }}>{icon}</Box>
      <Typography variant="h6">{title}</Typography>
      <Typography color="text.secondary" sx={{ mb: 1 }}>
        {body}
      </Typography>
      {action}
    </Stack>
  );
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  busy,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <DialogContentText component="div">{body}</DialogContentText>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant="contained" color="error" onClick={onConfirm} disabled={busy}>
          {confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function Loading() {
  return (
    <Box sx={{ py: 8, display: "grid", placeItems: "center" }}>
      <CircularProgress size={28} />
    </Box>
  );
}

export function IconTile({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        width: 36,
        height: 36,
        borderRadius: 1.5,
        bgcolor: brand.greenSoft,
        color: brand.greenDark,
        display: "grid",
        placeItems: "center",
        flexShrink: 0,
        "& svg": { fontSize: 20 },
      }}
    >
      {children}
    </Box>
  );
}
