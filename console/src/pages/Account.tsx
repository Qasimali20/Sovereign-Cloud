import AccountBalanceWalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined";
import CheckCircleOutlined from "@mui/icons-material/CheckCircleOutlined";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  IconButton,
  MenuItem,
  Skeleton,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { useEffect, useMemo, useState } from "react";

import { ApiError, downloadFile, planStore } from "../api/client";
import {
  type AlertLevel,
  type CustomLineInput,
  type CustomQuote,
  ORDER_STATUS_LABEL,
  type Order,
  type OrderStatus,
  type Package,
  type PayInstructions,
  type PrepaidUsage,
  type StoredFile,
  type UsageLine,
  useActivate,
  useBalanceUsage,
  useBillingSummary,
  useCancelOrder,
  useCustomQuote,
  useOrders,
  usePackages,
  usePlaceOrder,
  useSetAlertThreshold,
  useUploadProof,
  useUploadProofFiles,
} from "../api/billing";
import { useCatalog, useMe } from "../api/hooks";
import { BrandedLoader, useSlowPending } from "../components/BrandedLoader";
import { PaymentQr, transferPayload } from "../components/PaymentQr";
import { KeyValues, Loading, PageHeader, Panel } from "../components/ui";
import { dateTime, relativeTime, rupees } from "../format";
import { useCountUp, usePrefersReducedMotion } from "../motion";
import { brand } from "../theme";

type PaymentMethod = "bank_transfer" | "pay_order";

const STATUS_STYLE: Record<OrderStatus, { color: string; bg: string }> = {
  awaiting_payment: { color: brand.warnText, bg: brand.warnBg },
  under_review: { color: brand.warnText, bg: brand.warnBg },
  approved: { color: brand.okText, bg: brand.greenSoft },
  balance_credited: { color: brand.okText, bg: brand.greenSoft },
  rejected: { color: brand.errText, bg: brand.errBg },
  cancelled: { color: brand.inkSoft, bg: brand.muted },
};

function OrderStatusChip({ status }: { status: OrderStatus }) {
  const s = STATUS_STYLE[status];
  return (
    <Chip
      size="small"
      label={ORDER_STATUS_LABEL[status]}
      sx={{ bgcolor: s.bg, color: s.color, border: `1px solid ${s.color}33`, fontWeight: 600 }}
    />
  );
}

// The happy-path stages of a prepaid order; the progress bar fills to the current one.
const ORDER_STAGES: { key: OrderStatus; label: string }[] = [
  { key: "awaiting_payment", label: "Placed" },
  { key: "under_review", label: "In review" },
  { key: "approved", label: "Approved" },
  { key: "balance_credited", label: "Credited" },
];

/** A compact four-step timeline for an order on the happy path. The fill animates to the current stage when
 * the status advances (e.g. payment accepted), and holds still under "reduce motion". */
function OrderProgress({ status }: { status: OrderStatus }) {
  const reduced = usePrefersReducedMotion();
  const index = ORDER_STAGES.findIndex((s) => s.key === status);
  if (index < 0) return null; // rejected / cancelled are off the happy path
  const fill = ORDER_STAGES.length > 1 ? (index / (ORDER_STAGES.length - 1)) * 100 : 0;
  const current = ORDER_STAGES[index];
  return (
    <Box
      sx={{ mt: 2 }}
      role="progressbar"
      aria-label={`Order progress: ${current?.label ?? ORDER_STATUS_LABEL[status]}`}
      aria-valuemin={1}
      aria-valuemax={ORDER_STAGES.length}
      aria-valuenow={index + 1}
      aria-valuetext={current?.label}
    >
      <Box sx={{ position: "relative", height: 4, mx: 0.5, mb: 1 }}>
        <Box sx={{ position: "absolute", inset: 0, borderRadius: 2, bgcolor: brand.muted }} />
        <Box
          sx={{
            position: "absolute",
            top: 0,
            left: 0,
            height: 4,
            borderRadius: 2,
            bgcolor: brand.green,
            width: `${fill}%`,
            transition: reduced ? "none" : "width 600ms cubic-bezier(0.22, 1, 0.36, 1)",
          }}
        />
      </Box>
      <Stack direction="row" sx={{ justifyContent: "space-between" }}>
        {ORDER_STAGES.map((s, i) => (
          <Typography
            key={s.key}
            variant="caption"
            sx={{ color: i <= index ? brand.okText : "text.secondary", fontWeight: i === index ? 700 : 500 }}
          >
            {s.label}
          </Typography>
        ))}
      </Stack>
    </Box>
  );
}

function errorText(error: unknown): string {
  return error instanceof ApiError ? error.message : "Something went wrong. Try again.";
}

/** Download an order document with the bearer token (a plain link cannot send it). */
function DocButton({ url, filename, label }: { url: string; filename: string; label: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="small"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await downloadFile(url, filename);
        } finally {
          setBusy(false);
        }
      }}
    >
      {label}
    </Button>
  );
}

// ------------------------------------------------------------------------------------------------------------
// Activation
// ------------------------------------------------------------------------------------------------------------

function Activation() {
  const activate = useActivate();
  const { data: me } = useMe();
  const verified = me?.email_verified ?? true;
  const [form, setForm] = useState({ legal_name: "", billing_address: "", city: "", ntn: "", strn: "" });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const ready = verified && form.legal_name.trim() && form.billing_address.trim() && form.city.trim();

  return (
    <Panel
      title="Activate your account"
      subtitle="Confirm your billing details to activate. You will receive a free trial credit to start."
    >
      {!verified && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Verify your email first. Check your inbox for the verification link, then come back to activate and
          start buying.
        </Alert>
      )}
      {activate.isError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {errorText(activate.error)}
        </Alert>
      )}
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 6 }}>
          <TextField fullWidth label="Legal / registered name" value={form.legal_name} onChange={set("legal_name")} />
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <TextField fullWidth label="NTN (optional)" value={form.ntn} onChange={set("ntn")} />
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <TextField fullWidth label="STRN (optional)" value={form.strn} onChange={set("strn")} />
        </Grid>
        <Grid size={{ xs: 12, md: 8 }}>
          <TextField fullWidth label="Billing address" value={form.billing_address} onChange={set("billing_address")} />
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <TextField fullWidth label="City" value={form.city} onChange={set("city")} />
        </Grid>
      </Grid>
      <Button
        variant="contained"
        sx={{ mt: 2.5 }}
        disabled={!ready || activate.isPending}
        onClick={() => activate.mutate(form)}
      >
        {activate.isPending ? "Activating…" : "Activate account"}
      </Button>
    </Panel>
  );
}

// ------------------------------------------------------------------------------------------------------------
// Balance + pending payment
// ------------------------------------------------------------------------------------------------------------

/** A capped member sees their own allocation (budget) rather than the organisation's balance. */
function AllocationCard({ remaining, remainingPaisa, allocation }: { remaining: string; remainingPaisa: number; allocation: string }) {
  const animated = useCountUp(remainingPaisa);
  const settled = Math.round(animated) === remainingPaisa;
  return (
    <Card sx={{ bgcolor: brand.hero, color: brand.heroText, border: "none", mb: 2 }}>
      <CardContent sx={{ p: 3 }}>
        <Stack direction="row" sx={{ alignItems: "center", gap: 1, color: brand.heroMuted }}>
          <AccountBalanceWalletOutlined fontSize="small" />
          <Typography variant="body2">Your allocation remaining</Typography>
        </Stack>
        <Typography sx={{ fontSize: 40, fontWeight: 700, color: brand.green }} aria-live="polite">
          {settled ? remaining : rupees(animated / 100)}
        </Typography>
        <Typography variant="body2" sx={{ color: brand.heroSubtle }}>
          Of {allocation} allocated by your organisation · usage is drawn from this as you go.
        </Typography>
      </CardContent>
    </Card>
  );
}

function MemberAccount() {
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Home", to: "/" }, { label: "Account & usage" }]}
        title="Account & usage"
        subtitle="Your spend allocation and usage. Your organisation manages top-ups."
      />
      <MemberBalanceAndUsage />
    </>
  );
}

/** The member balance card reads from the same summary; split out so hooks stay at the top level. */
function MemberBalanceAndUsage() {
  const { data: summary } = useBillingSummary();
  if (!summary) return <Loading />;
  return (
    <>
      <AllocationCard
        remaining={summary.balance}
        remainingPaisa={summary.balance_paisa}
        allocation={summary.allocation ?? summary.balance}
      />
      <UsageAlertBanner />
      <UsageDashboard />
    </>
  );
}

function BalanceCard({ balance, balancePaisa, customerId }: { balance: string; balancePaisa: number; customerId: string | null }) {
  // Count up to the new balance when it changes (e.g. a top-up is credited). While animating we format the
  // in-between value ourselves; once settled we show the server's exact string so the format always matches.
  const animated = useCountUp(balancePaisa);
  const settled = Math.round(animated) === balancePaisa;
  return (
    <Card sx={{ bgcolor: brand.hero, color: brand.heroText, border: "none", mb: 2 }}>
      <CardContent sx={{ p: 3 }}>
        <Stack direction="row" sx={{ alignItems: "center", gap: 1, color: brand.heroMuted }}>
          <AccountBalanceWalletOutlined fontSize="small" />
          <Typography variant="body2">Prepaid balance</Typography>
        </Stack>
        <Typography sx={{ fontSize: 40, fontWeight: 700, color: brand.green }} aria-live="polite">
          {settled ? balance : rupees(animated / 100)}
        </Typography>
        <Typography variant="body2" sx={{ color: brand.heroSubtle }}>
          Customer ID {customerId ?? "—"} · usage is drawn from this balance as you go.
        </Typography>
      </CardContent>
    </Card>
  );
}

// ------------------------------------------------------------------------------------------------------------
// Usage & low-balance alerts
// ------------------------------------------------------------------------------------------------------------

const ALERT_SEVERITY: Record<Exclude<AlertLevel, "ok">, "warning" | "error"> = {
  low: "warning",
  critical: "error",
  empty: "error",
};

const ALERT_MESSAGE: Record<Exclude<AlertLevel, "ok">, string> = {
  low: "Your balance is running low. Top up to avoid interruption.",
  critical: "Your balance is critically low — top up now to keep your services running.",
  empty: "Your balance is exhausted. Requests are blocked until you top up.",
};

function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card sx={{ height: "100%" }}>
      <CardContent sx={{ p: 2.5 }}>
        <Typography variant="caption" color="text.secondary">
          {label}
        </Typography>
        <Typography sx={{ fontSize: 24, fontWeight: 700, mt: 0.5 }}>{value}</Typography>
        {hint && (
          <Typography variant="caption" color="text.secondary">
            {hint}
          </Typography>
        )}
      </CardContent>
    </Card>
  );
}

/** A span of days rendered in human terms: "20 days", "1 month 15 days", "1 year 2 months". */
function SpendTable({ title, rows, keyLabel }: { title: string; rows: UsageLine[]; keyLabel: string }) {
  if (rows.length === 0) return null;
  return (
    <Panel title={title}>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>{keyLabel}</TableCell>
            <TableCell align="right">Tokens in</TableCell>
            <TableCell align="right">Tokens out</TableCell>
            <TableCell align="right">Spend</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((r, i) => (
            <TableRow key={r.model_id ?? r.api_key_id ?? i}>
              <TableCell>{r.name}</TableCell>
              <TableCell align="right">{r.tokens_in.toLocaleString()}</TableCell>
              <TableCell align="right">{r.tokens_out.toLocaleString()}</TableCell>
              <TableCell align="right">{r.spend}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Panel>
  );
}

function AlertThresholdSetter({ usage }: { usage: PrepaidUsage }) {
  const setThreshold = useSetAlertThreshold();
  const [value, setValue] = useState(String(usage.threshold_paisa / 100));
  const paisa = Math.round(Number(value) * 100);
  const valid = Number.isFinite(paisa) && paisa >= 0;
  const dirty = paisa !== usage.threshold_paisa;

  return (
    <Panel
      title="Low-balance alert"
      subtitle="We'll notify your admins when your balance drops to this amount, and again when it's nearly gone."
    >
      {setThreshold.isError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {errorText(setThreshold.error)}
        </Alert>
      )}
      <Stack direction="row" sx={{ gap: 1.5, alignItems: "flex-start", flexWrap: "wrap" }}>
        <TextField
          label="Alert me at (Rs)"
          type="number"
          size="small"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          helperText={usage.threshold_paisa > 0 ? `Currently ${usage.threshold}` : "No alert set"}
        />
        <Button
          variant="contained"
          sx={{ mt: 0.5 }}
          disabled={!valid || !dirty || setThreshold.isPending}
          onClick={() => setThreshold.mutate(paisa)}
        >
          {setThreshold.isPending ? "Saving…" : "Save"}
        </Button>
        {usage.threshold_paisa > 0 && (
          <Button
            sx={{ mt: 0.5 }}
            disabled={setThreshold.isPending}
            onClick={() => {
              setValue("0");
              setThreshold.mutate(0);
            }}
          >
            Turn off
          </Button>
        )}
      </Stack>
    </Panel>
  );
}

/** The low-balance alert, shown above the tabs so it stays visible whichever tab is open. */
function UsageAlertBanner() {
  const { data: usage } = useBalanceUsage();
  if (!usage || usage.alert_level === "ok") return null;
  return (
    <Alert severity={ALERT_SEVERITY[usage.alert_level]} sx={{ mb: 2 }}>
      {ALERT_MESSAGE[usage.alert_level]}
    </Alert>
  );
}

function UsageDashboard() {
  const { data: usage, isLoading, isError, error } = useBalanceUsage();
  const { data: me } = useMe();
  const isAdmin = me?.role === "admin";

  if (isError) {
    return (
      <Panel title="Usage">
        <Alert severity="error">{errorText(error)}</Alert>
      </Panel>
    );
  }

  if (isLoading || !usage) {
    return (
      <Panel title="Usage">
        <Grid container spacing={2}>
          {[0, 1, 2].map((i) => (
            <Grid size={{ xs: 12, sm: 4 }} key={i}>
              <Skeleton variant="rounded" height={96} />
            </Grid>
          ))}
        </Grid>
      </Panel>
    );
  }

  return (
    <>
      <Panel title="Usage" subtitle={`Spend over the last ${usage.window_days} days.`}>
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <StatTile label="Daily burn" value={usage.daily_burn} hint={`Average over ${usage.window_days} days`} />
          </Grid>
          {usage.scope !== "member" && (
            <Grid size={{ xs: 12, sm: 6 }}>
              <StatTile label="Trial remaining" value={usage.trial_remaining} />
            </Grid>
          )}
        </Grid>
      </Panel>
      <SpendTable title="Spend by model" rows={usage.by_model} keyLabel="Model" />
      <SpendTable title="Spend by API key" rows={usage.by_key} keyLabel="API key" />
      {isAdmin && <AlertThresholdSetter usage={usage} />}
    </>
  );
}

function PayDetail({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <Box>
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
      <Typography sx={{ fontWeight: 500 }}>{value}</Typography>
    </Box>
  );
}

function ProofForm({ order }: { order: Order }) {
  const upload = useUploadProof(order.id);
  const uploadFiles = useUploadProofFiles(order.id);
  const [form, setForm] = useState({ reference: "", bank: "", amount: String(order.total_paisa / 100), note: "" });
  const [files, setFiles] = useState<StoredFile[]>([]);
  const [wht, setWht] = useState("");
  const [whtFile, setWhtFile] = useState<StoredFile | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const amountPaisa = Math.round(Number(form.amount) * 100);
  const whtPaisa = Math.round(Number(wht) * 100) || 0;
  const ready = form.reference.trim() && amountPaisa > 0;
  const slowSubmit = useSlowPending(upload.isPending);

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = ""; // let the same file be re-selected after a removal
    if (picked.length === 0) return;
    uploadFiles.mutate(picked, { onSuccess: (r) => setFiles((f) => [...f, ...r.files].slice(0, 10)) });
  };

  const onPickCert = (e: React.ChangeEvent<HTMLInputElement>) => {
    const first = e.target.files?.[0];
    e.target.value = "";
    if (!first) return;
    uploadFiles.mutate([first], { onSuccess: (r) => setWhtFile(r.files[0] ?? null) });
  };

  return (
    <Box sx={{ mt: 2 }}>
      <Typography sx={{ fontWeight: 600, mb: 1 }}>Confirm your payment</Typography>
      {upload.isError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {errorText(upload.error)}
        </Alert>
      )}
      {uploadFiles.isError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {errorText(uploadFiles.error)}
        </Alert>
      )}
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 6 }}>
          <TextField fullWidth label="Transaction reference" value={form.reference} onChange={set("reference")} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <TextField fullWidth label="Amount paid (Rs)" type="number" value={form.amount} onChange={set("amount")} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <TextField fullWidth label="Your bank (optional)" value={form.bank} onChange={set("bank")} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <TextField fullWidth label="Note (optional)" value={form.note} onChange={set("note")} />
        </Grid>
      </Grid>

      <Box sx={{ mt: 2 }}>
        <Button component="label" variant="outlined" size="small" disabled={uploadFiles.isPending || files.length >= 10}>
          {uploadFiles.isPending ? "Uploading…" : "Attach payment slip"}
          <input hidden type="file" multiple accept="image/jpeg,image/png,application/pdf" onChange={onPick} />
        </Button>
        <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
          JPG, PNG or PDF — the bank slip or pay-order scan helps us verify faster.
        </Typography>
        {files.length > 0 && (
          <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1, mt: 1.5 }}>
            {files.map((f) => (
              <Chip
                key={f.key}
                label={f.filename}
                onDelete={() => setFiles((fs) => fs.filter((x) => x.key !== f.key))}
                size="small"
              />
            ))}
          </Stack>
        )}
      </Box>

      <Box sx={{ mt: 2, p: 2, borderRadius: 1.5, bgcolor: brand.muted }}>
        <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>
          Withholding tax (optional)
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1.5 }}>
          If you deducted withholding tax, enter the amount and attach the certificate. We credit the full
          order once the certificate covers the difference.
        </Typography>
        <Grid container spacing={2} sx={{ alignItems: "center" }}>
          <Grid size={{ xs: 12, sm: 5 }}>
            <TextField
              fullWidth
              size="small"
              label="WHT amount (Rs)"
              type="number"
              value={wht}
              onChange={(e) => setWht(e.target.value)}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 7 }}>
            <Button component="label" variant="outlined" size="small" disabled={uploadFiles.isPending}>
              {whtFile ? "Replace certificate" : "Attach WHT certificate"}
              <input hidden type="file" accept="image/jpeg,image/png,application/pdf" onChange={onPickCert} />
            </Button>
            {whtFile && (
              <Chip
                label={whtFile.filename}
                onDelete={() => setWhtFile(null)}
                size="small"
                sx={{ ml: 1 }}
              />
            )}
          </Grid>
        </Grid>
      </Box>

      <Button
        variant="contained"
        sx={{ mt: 2 }}
        disabled={!ready || upload.isPending || uploadFiles.isPending}
        onClick={() =>
          upload.mutate({
            method: order.payment_method,
            amount_paisa: amountPaisa,
            reference: form.reference.trim(),
            bank: form.bank.trim(),
            note: form.note.trim(),
            files: files.map((f) => f.key),
            wht_amount_paisa: whtPaisa,
            wht_certificate_file: whtFile?.key ?? "",
          })
        }
      >
        {upload.isPending ? "Submitting…" : "I have paid — submit for review"}
      </Button>
      {slowSubmit && <BrandedLoader variant="fullscreen" message="Submitting your payment…" />}
    </Box>
  );
}

function PendingPayment({ order, pay }: { order: Order; pay: PayInstructions }) {
  const cancel = useCancelOrder(order.id);
  const bank = order.payment_method === "bank_transfer";
  return (
    <Panel
      title={`Payment due — ${order.order_number}`}
      subtitle={`${order.total} payable by ${bank ? "bank transfer" : "pay order"}`}
      action={
        <Stack direction="row" spacing={1}>
          {order.proforma_url && (
            <DocButton url={order.proforma_url} filename={`${order.order_number}-proforma.pdf`} label="Proforma" />
          )}
          <Button color="inherit" disabled={cancel.isPending} onClick={() => cancel.mutate()}>
            Cancel order
          </Button>
        </Stack>
      }
      sx={{ borderLeft: `3px solid ${brand.warnText}` }}
    >
      {order.status === "rejected" && order.proof?.reason && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Your last proof was returned: {order.proof.reason}. Check the details and submit again.
        </Alert>
      )}
      {pay.unconfigured.length > 0 ? (
        <Alert severity="info" sx={{ mb: 2 }}>
          Payment details are being finalised. Please contact us to complete this payment.
        </Alert>
      ) : (
        <Box sx={{ p: 2, borderRadius: 1.5, bgcolor: brand.muted }}>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 1.5 }}>
            {bank ? "Transfer to" : "Make the pay order payable to"}
          </Typography>
          <Stack direction="row" sx={{ flexWrap: "wrap", alignItems: "flex-start", columnGap: 5, rowGap: 1.5 }}>
            {bank ? (
              <>
                <Stack direction="row" sx={{ flexWrap: "wrap", columnGap: 5, rowGap: 1.5, flex: 1, minWidth: 220 }}>
                  <PayDetail label="Account title" value={pay.bank_account_title} />
                  <PayDetail label="Bank" value={pay.bank_name} />
                  <PayDetail label="Branch" value={pay.bank_branch} />
                  <PayDetail label="Account number" value={pay.bank_account_number} />
                  <PayDetail label="IBAN" value={pay.bank_iban} />
                </Stack>
                {pay.bank_iban && (
                  <PaymentQr
                    payload={transferPayload({
                      accountTitle: pay.bank_account_title,
                      bank: pay.bank_name,
                      iban: pay.bank_iban,
                      amountRupees: order.total_paisa / 100,
                      reference: order.order_number,
                    })}
                  />
                )}
              </>
            ) : (
              <>
                <PayDetail label="Payee" value={pay.pay_order_payee} />
                <PayDetail label="Deliver to" value={pay.office_address} />
              </>
            )}
          </Stack>
        </Box>
      )}
      <OrderProgress status={order.status} />
      <ProofForm order={order} />
    </Panel>
  );
}

function UnderReviewNotice({ order }: { order: Order }) {
  return (
    <Panel sx={{ borderLeft: `3px solid ${brand.okText}` }}>
      <Stack direction="row" sx={{ gap: 1.5, alignItems: "center" }}>
        <CheckCircleOutlined sx={{ color: brand.okText }} />
        <Box>
          <Typography sx={{ fontWeight: 600 }}>Payment received for {order.order_number}</Typography>
          <Typography variant="body2" color="text.secondary">
            We are reviewing it, usually within 24 hours. Your balance updates once it is approved.
          </Typography>
        </Box>
      </Stack>
      <OrderProgress status={order.status} />
    </Panel>
  );
}

// ------------------------------------------------------------------------------------------------------------
// Add credit: standard packages and the custom calculator
// ------------------------------------------------------------------------------------------------------------

function PackageCard({
  pkg,
  method,
  onBuy,
  busy,
  highlighted,
}: {
  pkg: Package;
  method: PaymentMethod;
  onBuy: () => void;
  busy: boolean;
  highlighted?: boolean;
}) {
  const bonus = pkg.bonus_credit_paisa > 0;
  return (
    <Card
      sx={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        ...(highlighted ? { borderColor: brand.green, borderWidth: 2, boxShadow: `0 0 0 1px ${brand.green}` } : {}),
      }}
    >
      <CardContent sx={{ p: 2.5, flex: 1 }}>
        <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
          <Typography variant="h6">{pkg.name}</Typography>
          {highlighted && <Chip size="small" label="From pricing" sx={{ bgcolor: brand.greenSoft, color: brand.okText }} />}
        </Stack>
        <Typography sx={{ fontSize: 28, fontWeight: 700, mt: 1 }}>{pkg.price}</Typography>
        <Typography variant="body2" color="text.secondary">
          {pkg.credit} credit{bonus ? " (bonus included)" : ""}
          {pkg.validity_days ? ` · valid ${pkg.validity_days} days` : ""}
        </Typography>
      </CardContent>
      <Box sx={{ p: 2.5, pt: 0 }}>
        <Button fullWidth variant="contained" disabled={busy} onClick={onBuy}>
          Buy with {method === "bank_transfer" ? "bank transfer" : "pay order"}
        </Button>
      </Box>
    </Card>
  );
}

const EMPTY_LINE: CustomLineInput = { model_id: "", input_tokens: 0, output_tokens: 0 };

function CustomCalculator({ method, onBuy, busy }: { method: PaymentMethod; onBuy: (lines: CustomLineInput[]) => void; busy: boolean }) {
  const { data: catalog } = useCatalog();
  const quote = useCustomQuote();
  const [lines, setLines] = useState<CustomLineInput[]>([{ ...EMPTY_LINE }]);
  const chatModels = useMemo(() => (catalog?.models ?? []).filter((m) => (m.kind ?? "chat") === "chat"), [catalog]);

  const complete = lines.filter((l) => l.model_id && (l.input_tokens > 0 || l.output_tokens > 0));
  const quoteMutate = quote.mutate;
  useEffect(() => {
    if (complete.length === 0) return;
    const id = window.setTimeout(() => quoteMutate(complete), 350);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(complete), quoteMutate]);

  const result: CustomQuote | undefined = complete.length ? quote.data : undefined;
  const setLine = (i: number, patch: Partial<CustomLineInput>) =>
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  return (
    <Panel
      title="Build a custom top-up"
      subtitle="Estimate the tokens you need per model; the price is calculated live from the catalogue."
    >
      <Stack sx={{ gap: 1.5 }}>
        {lines.map((line, i) => (
          <Grid container spacing={1.5} key={i} sx={{ alignItems: "center" }}>
            <Grid size={{ xs: 12, sm: 5 }}>
              <TextField
                select
                fullWidth
                size="small"
                label="Model"
                value={line.model_id}
                onChange={(e) => setLine(i, { model_id: e.target.value })}
              >
                {chatModels.map((m) => (
                  <MenuItem key={m.id} value={m.id}>
                    {m.name}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 6, sm: 3 }}>
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Input tokens"
                value={line.input_tokens || ""}
                onChange={(e) => setLine(i, { input_tokens: Math.max(0, Number(e.target.value)) })}
              />
            </Grid>
            <Grid size={{ xs: 6, sm: 3 }}>
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Output tokens"
                value={line.output_tokens || ""}
                onChange={(e) => setLine(i, { output_tokens: Math.max(0, Number(e.target.value)) })}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 1 }}>
              <IconButton
                size="small"
                disabled={lines.length === 1}
                onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}
                aria-label="Remove line"
              >
                ×
              </IconButton>
            </Grid>
          </Grid>
        ))}
      </Stack>
      <Button size="small" sx={{ mt: 1 }} onClick={() => setLines((ls) => [...ls, { ...EMPTY_LINE }])}>
        + Add another model
      </Button>

      <Divider sx={{ my: 2 }} />
      <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 2 }}>
        <Box>
          <Typography variant="caption" color="text.secondary">
            Total (tax included)
          </Typography>
          <Typography sx={{ fontSize: 24, fontWeight: 700 }}>{result ? result.total : "—"}</Typography>
          {result?.below_minimum && (
            <Typography variant="caption" color="error">
              Below the minimum custom order of {rupees(result.min_custom_order_paisa / 100)}.
            </Typography>
          )}
        </Box>
        <Button
          variant="contained"
          disabled={busy || !result || result.below_minimum}
          onClick={() => onBuy(complete)}
        >
          Buy with {method === "bank_transfer" ? "bank transfer" : "pay order"}
        </Button>
      </Stack>
    </Panel>
  );
}

function AddCredit({ packages, hasPending }: { packages: Package[]; hasPending: boolean }) {
  const place = usePlaceOrder();
  const slowPlace = useSlowPending(place.isPending);
  const [method, setMethod] = useState<PaymentMethod>("bank_transfer");
  // A package chosen on the public pricing page (via /signup?plan=) is highlighted here, then forgotten.
  const [plan] = useState(() => planStore.get());
  useEffect(() => {
    if (plan) planStore.clear();
  }, [plan]);

  // Only one open order at a time: while one is awaiting payment, point back to it (shown above) instead of
  // re-listing every package below the payment panel, which is what made buying feel cluttered.
  if (hasPending) {
    return (
      <Panel title="Add credit">
        <Alert severity="info">
          You have an order awaiting payment, shown above. Pay it or cancel it before starting another top-up.
        </Alert>
      </Panel>
    );
  }

  return (
    <>
      <Panel title="Add credit" subtitle="Top-ups are prepaid: pay, we verify, and your balance is credited.">
        {place.isError && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {errorText(place.error)}
          </Alert>
        )}
        <Typography variant="caption" color="text.secondary">
          Payment method
        </Typography>
        <ToggleButtonGroup
          exclusive
          size="small"
          value={method}
          onChange={(_, v: PaymentMethod | null) => v && setMethod(v)}
          sx={{ display: "block", mt: 0.5, mb: 2 }}
        >
          <ToggleButton value="bank_transfer">Bank transfer</ToggleButton>
          <ToggleButton value="pay_order">Pay order</ToggleButton>
        </ToggleButtonGroup>
        {packages.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            No standard packages are available yet — build a custom top-up below.
          </Typography>
        ) : (
          <Grid container spacing={2}>
            {packages.map((pkg) => (
              <Grid size={{ xs: 12, sm: 6, md: 4 }} key={pkg.id}>
                <PackageCard
                  pkg={pkg}
                  method={method}
                  busy={place.isPending}
                  highlighted={pkg.id === plan}
                  onBuy={() => place.mutate({ type: "standard", payment_method: method, package_id: pkg.id })}
                />
              </Grid>
            ))}
          </Grid>
        )}
      </Panel>
      <CustomCalculator
        method={method}
        busy={place.isPending}
        onBuy={(lines) => place.mutate({ type: "custom", payment_method: method, lines })}
      />
      {slowPlace && <BrandedLoader variant="fullscreen" message="Placing your order…" />}
    </>
  );
}

// ------------------------------------------------------------------------------------------------------------
// Orders history
// ------------------------------------------------------------------------------------------------------------

function OrdersTable({ orders }: { orders: Order[] }) {
  if (orders.length === 0) return null;
  return (
    <Panel title="Orders">
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>Order</TableCell>
            <TableCell>Placed</TableCell>
            <TableCell align="right">Amount</TableCell>
            <TableCell>Status</TableCell>
            <TableCell align="right">Documents</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {orders.map((o) => (
            <TableRow key={o.id}>
              <TableCell>{o.order_number}</TableCell>
              <TableCell>
                <Typography variant="body2" title={dateTime(o.created_at)}>
                  {relativeTime(o.created_at)}
                </Typography>
              </TableCell>
              <TableCell align="right">{o.total}</TableCell>
              <TableCell>
                <OrderStatusChip status={o.status} />
              </TableCell>
              <TableCell align="right">
                <Stack direction="row" spacing={0.5} sx={{ justifyContent: "flex-end" }}>
                  {o.proforma_url && (
                    <DocButton url={o.proforma_url} filename={`${o.order_number}-proforma.pdf`} label="Proforma" />
                  )}
                  {o.receipt_url && (
                    <DocButton url={o.receipt_url} filename={`${o.order_number}-receipt.pdf`} label="Receipt" />
                  )}
                  {o.tax_invoice_url && (
                    <DocButton url={o.tax_invoice_url} filename={`${o.order_number}-tax-invoice.pdf`} label="Tax invoice" />
                  )}
                </Stack>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Panel>
  );
}

// ------------------------------------------------------------------------------------------------------------
// Page
// ------------------------------------------------------------------------------------------------------------

export function Account() {
  const { data: summary } = useBillingSummary();
  const { data: packages } = usePackages();
  const { data: orders } = useOrders();
  const [tab, setTab] = useState(0);

  if (!summary) return <Loading />;

  // A capped member sees only their own allocation and usage, never the organisation's balance, orders or
  // top-up controls (which require an admin anyway).
  if (summary.scope === "member") return <MemberAccount />;

  const activated = summary.activation_status === "activated";
  const orderList = orders ?? [];
  // The single order that needs the customer's attention: awaiting payment (new) or returned (rejected).
  const pending = orderList.find((o) => o.status === "awaiting_payment" || o.status === "rejected");
  const underReview = orderList.find((o) => o.status === "under_review");

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Home", to: "/" }, { label: "Account & credit" }]}
        title="Account & credit"
        subtitle="Your prepaid balance, top-ups and payment history."
      />

      {!activated ? (
        <>
          <Panel>
            <KeyValues
              items={[
                ["Status", <Chip key="s" size="small" label="Not activated" sx={{ bgcolor: brand.warnBg, color: brand.warnText }} />],
                ["Balance", summary.balance],
              ]}
            />
          </Panel>
          <Activation />
        </>
      ) : (
        <>
          <BalanceCard balance={summary.balance} balancePaisa={summary.balance_paisa} customerId={summary.customer_id} />
          <UsageAlertBanner />
          {pending && <PendingPayment order={pending} pay={summary.pay_instructions} />}
          {underReview && !pending && <UnderReviewNotice order={underReview} />}

          <Tabs
            value={tab}
            onChange={(_, v: number) => setTab(v)}
            sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}
          >
            <Tab label="Add credit" />
            <Tab label="Usage" />
            <Tab label={`Orders${orderList.length ? ` (${orderList.length})` : ""}`} />
          </Tabs>

          {tab === 0 && <AddCredit packages={packages ?? []} hasPending={Boolean(pending)} />}
          {tab === 1 && <UsageDashboard />}
          {tab === 2 &&
            (orderList.length > 0 ? (
              <OrdersTable orders={orderList} />
            ) : (
              <Panel title="Orders">
                <Typography color="text.secondary">No orders yet. Add credit to place your first order.</Typography>
              </Panel>
            ))}
        </>
      )}
    </>
  );
}
