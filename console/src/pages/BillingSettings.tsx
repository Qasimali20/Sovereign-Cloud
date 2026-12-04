import AddOutlined from "@mui/icons-material/AddOutlined";
import ArrowDownwardOutlined from "@mui/icons-material/ArrowDownwardOutlined";
import ArrowUpwardOutlined from "@mui/icons-material/ArrowUpwardOutlined";
import DeleteOutlined from "@mui/icons-material/DeleteOutlined";
import EditOutlined from "@mui/icons-material/EditOutlined";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  IconButton,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { useEffect, useState } from "react";

import {
  type AdminPackage,
  type AdminSettings,
  type PackageBody,
  type SettingsPatch,
  useAdminPackages,
  useAdminSettings,
  useCreatePackage,
  useDeletePackage,
  useUpdatePackage,
  useUpdateSettings,
} from "../api/adminBilling";
import { ApiError } from "../api/client";
import { Loading, PageHeader, Panel } from "../components/ui";
import { rupees } from "../format";

function errorText(error: unknown): string {
  return error instanceof ApiError ? error.message : "Something went wrong.";
}

const toRupees = (paisa: number) => String(paisa / 100);
const toPaisa = (value: string | undefined) => Math.round(Number(value ?? 0) * 100);

// ------------------------------------------------------------------------------------------------------------
// Business-value settings
// ------------------------------------------------------------------------------------------------------------

type FormState = Record<string, string>;

function fromSettings(s: AdminSettings): FormState {
  return {
    tax_rate: String(Math.round(s.tax_rate * 10000) / 100),
    bank_account_title: s.bank_account_title,
    bank_name: s.bank_name,
    bank_branch: s.bank_branch,
    bank_account_number: s.bank_account_number,
    bank_iban: s.bank_iban,
    pay_order_payee: s.pay_order_payee,
    office_address: s.office_address,
    min_custom_order: toRupees(s.min_custom_order_paisa),
    trial_amount: toRupees(s.trial_amount_paisa),
    trial_days: String(s.trial_days),
    order_hold_hours: String(s.order_hold_hours),
    review_hours: String(s.review_hours),
    escalation_hours: String(s.escalation_hours),
    zero_balance_buffer: toRupees(s.zero_balance_buffer_paisa),
  };
}

function toPatch(f: FormState): SettingsPatch {
  return {
    tax_rate: Number(f.tax_rate) / 100,
    bank_account_title: f.bank_account_title,
    bank_name: f.bank_name,
    bank_branch: f.bank_branch,
    bank_account_number: f.bank_account_number,
    bank_iban: f.bank_iban,
    pay_order_payee: f.pay_order_payee,
    office_address: f.office_address,
    min_custom_order_paisa: toPaisa(f.min_custom_order),
    trial_amount_paisa: toPaisa(f.trial_amount),
    trial_days: Math.round(Number(f.trial_days)),
    order_hold_hours: Math.round(Number(f.order_hold_hours)),
    review_hours: Math.round(Number(f.review_hours)),
    escalation_hours: Math.round(Number(f.escalation_hours)),
    zero_balance_buffer_paisa: toPaisa(f.zero_balance_buffer),
  };
}

function SettingsForm({ settings }: { settings: AdminSettings }) {
  const update = useUpdateSettings();
  const [form, setForm] = useState<FormState>(() => fromSettings(settings));
  useEffect(() => setForm(fromSettings(settings)), [settings]);
  const field = (key: string, label: string, props: object = {}) => (
    <TextField
      fullWidth
      size="small"
      label={label}
      value={form[key] ?? ""}
      onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
      {...props}
    />
  );

  return (
    <>
      {settings.unconfigured.length > 0 && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          These values still need setting before the journey works end to end: {settings.unconfigured.join(", ")}.
        </Alert>
      )}
      {update.isError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {errorText(update.error)}
        </Alert>
      )}
      {update.isSuccess && (
        <Alert severity="success" sx={{ mb: 2 }}>
          Settings saved.
        </Alert>
      )}

      <Panel title="Tax & balance" subtitle="Applied to new orders and to the pay-as-you-go cut-off.">
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 4 }}>{field("tax_rate", "Tax rate (%)", { type: "number" })}</Grid>
          <Grid size={{ xs: 12, sm: 4 }}>{field("min_custom_order", "Minimum custom order (Rs)", { type: "number" })}</Grid>
          <Grid size={{ xs: 12, sm: 4 }}>{field("zero_balance_buffer", "Zero-balance buffer (Rs)", { type: "number" })}</Grid>
        </Grid>
      </Panel>

      <Panel title="Bank transfer details" subtitle="Shown to customers on the payment page.">
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 6 }}>{field("bank_account_title", "Account title")}</Grid>
          <Grid size={{ xs: 12, sm: 6 }}>{field("bank_name", "Bank name")}</Grid>
          <Grid size={{ xs: 12, sm: 6 }}>{field("bank_branch", "Branch")}</Grid>
          <Grid size={{ xs: 12, sm: 6 }}>{field("bank_account_number", "Account number")}</Grid>
          <Grid size={{ xs: 12, sm: 6 }}>{field("bank_iban", "IBAN")}</Grid>
        </Grid>
      </Panel>

      <Panel title="Pay order" subtitle="For customers who pay by pay order / demand draft.">
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 6 }}>{field("pay_order_payee", "Payee name")}</Grid>
          <Grid size={{ xs: 12, sm: 6 }}>{field("office_address", "Office address (for delivery)")}</Grid>
        </Grid>
      </Panel>

      <Panel title="Trial & time windows" subtitle="The free trial and how long each stage waits.">
        <Grid container spacing={2}>
          <Grid size={{ xs: 6, sm: 4 }}>{field("trial_amount", "Trial credit (Rs)", { type: "number" })}</Grid>
          <Grid size={{ xs: 6, sm: 4 }}>{field("trial_days", "Trial validity (days)", { type: "number" })}</Grid>
          <Grid size={{ xs: 6, sm: 4 }}>{field("order_hold_hours", "Order hold (hours)", { type: "number" })}</Grid>
          <Grid size={{ xs: 6, sm: 4 }}>{field("review_hours", "Review target (hours)", { type: "number" })}</Grid>
          <Grid size={{ xs: 6, sm: 4 }}>{field("escalation_hours", "Escalate after (hours)", { type: "number" })}</Grid>
        </Grid>
      </Panel>

      <Button variant="contained" disabled={update.isPending} onClick={() => update.mutate(toPatch(form))}>
        {update.isPending ? "Saving…" : "Save settings"}
      </Button>
    </>
  );
}

// ------------------------------------------------------------------------------------------------------------
// Packages
// ------------------------------------------------------------------------------------------------------------

function blankForm() {
  return { name: "", price: "", credit: "", bonus: "", validity: "", sort: "0" };
}

function formFor(pkg: AdminPackage) {
  return {
    name: pkg.name,
    price: toRupees(pkg.price_paisa),
    credit: toRupees(pkg.credit_paisa),
    bonus: pkg.bonus_credit_paisa ? toRupees(pkg.bonus_credit_paisa) : "",
    validity: pkg.validity_days == null ? "" : String(pkg.validity_days),
    sort: String(pkg.sort_order),
  };
}

/** Create a new package (edit = null) or edit an existing one (edit = the package). */
function PackageDialog({
  open,
  edit,
  onClose,
}: {
  open: boolean;
  edit: AdminPackage | null;
  onClose: () => void;
}) {
  const create = useCreatePackage();
  const update = useUpdatePackage();
  const [form, setForm] = useState(blankForm);
  // Re-seed the form whenever the dialog opens for a different package (or for a fresh create).
  useEffect(() => {
    if (open) setForm(edit ? formFor(edit) : blankForm());
  }, [open, edit]);

  const set = (k: keyof ReturnType<typeof blankForm>) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const ready = Boolean(form.name.trim()) && Number(form.price) > 0 && Number(form.credit) > 0;
  const mutation = edit ? update : create;

  const submit = () => {
    const body: PackageBody = {
      name: form.name.trim(),
      price_paisa: toPaisa(form.price),
      credit_paisa: toPaisa(form.credit),
      bonus_credit_paisa: form.bonus ? toPaisa(form.bonus) : 0,
      validity_days: form.validity ? Math.round(Number(form.validity)) : null,
      sort_order: Math.round(Number(form.sort)) || 0,
    };
    if (edit) update.mutate({ id: edit.id, patch: body }, { onSuccess: onClose });
    else create.mutate(body, { onSuccess: onClose });
  };

  return (
    <Dialog open={open} onClose={mutation.isPending ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{edit ? `Edit ${edit.name}` : "New package"}</DialogTitle>
      <DialogContent>
        {mutation.isError && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {errorText(mutation.error)}
          </Alert>
        )}
        <Grid container spacing={2} sx={{ mt: 0 }}>
          <Grid size={{ xs: 12 }}>
            <TextField fullWidth size="small" label="Name" value={form.name} onChange={set("name")} />
          </Grid>
          <Grid size={{ xs: 6 }}>
            <TextField fullWidth size="small" type="number" label="Price incl. tax (Rs)" value={form.price} onChange={set("price")} />
          </Grid>
          <Grid size={{ xs: 6 }}>
            <TextField fullWidth size="small" type="number" label="Credit (Rs)" value={form.credit} onChange={set("credit")} />
          </Grid>
          <Grid size={{ xs: 6 }}>
            <TextField fullWidth size="small" type="number" label="Bonus credit (Rs)" value={form.bonus} onChange={set("bonus")} />
          </Grid>
          <Grid size={{ xs: 6 }}>
            <TextField fullWidth size="small" type="number" label="Validity (days, blank = none)" value={form.validity} onChange={set("validity")} />
          </Grid>
          <Grid size={{ xs: 6 }}>
            <TextField fullWidth size="small" type="number" label="Sort order" value={form.sort} onChange={set("sort")} />
          </Grid>
        </Grid>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button variant="contained" disabled={!ready || mutation.isPending} onClick={submit}>
          {edit ? "Save changes" : "Create"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function PackagesTable() {
  const { data: packages } = useAdminPackages();
  const toggle = useUpdatePackage();
  const reorder = useUpdatePackage();
  const remove = useDeletePackage();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<AdminPackage | null>(null);
  if (!packages) return <Loading />;

  // Reorder by swapping the sort_order of a package with its neighbour in the displayed order. If two
  // packages share a sort_order the swap gives the moved one a distinct slot so the move still sticks.
  const move = (index: number, delta: -1 | 1) => {
    const a = packages[index];
    const b = packages[index + delta];
    if (!a || !b) return;
    const aSort = a.sort_order === b.sort_order ? b.sort_order + delta : b.sort_order;
    reorder.mutate({ id: a.id, patch: { sort_order: aSort } });
    reorder.mutate({ id: b.id, patch: { sort_order: a.sort_order } });
  };

  return (
    <Panel
      title="Standard packages"
      subtitle="The fixed top-ups customers can buy. Deactivate to hide one without losing its history."
      action={
        <Button size="small" variant="outlined" startIcon={<AddOutlined />} onClick={() => setCreating(true)}>
          New package
        </Button>
      }
    >
      {(remove.isError || reorder.isError) && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {errorText(remove.error ?? reorder.error)}
        </Alert>
      )}
      {packages.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          No packages yet. Customers can still build custom top-ups.
        </Typography>
      ) : (
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell sx={{ width: 72 }}>Order</TableCell>
              <TableCell>Name</TableCell>
              <TableCell align="right">Price</TableCell>
              <TableCell align="right">Credit</TableCell>
              <TableCell align="center">Active</TableCell>
              <TableCell align="right" />
            </TableRow>
          </TableHead>
          <TableBody>
            {packages.map((pkg: AdminPackage, index: number) => (
              <TableRow key={pkg.id}>
                <TableCell>
                  <IconButton
                    size="small"
                    aria-label="Move package up"
                    disabled={index === 0 || reorder.isPending}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUpwardOutlined fontSize="small" />
                  </IconButton>
                  <IconButton
                    size="small"
                    aria-label="Move package down"
                    disabled={index === packages.length - 1 || reorder.isPending}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDownwardOutlined fontSize="small" />
                  </IconButton>
                </TableCell>
                <TableCell>
                  {pkg.name}
                  {!pkg.is_active && <Chip size="small" label="Hidden" sx={{ ml: 1 }} />}
                </TableCell>
                <TableCell align="right">{rupees(pkg.price_paisa / 100)}</TableCell>
                <TableCell align="right">
                  {rupees((pkg.credit_paisa + pkg.bonus_credit_paisa) / 100)}
                </TableCell>
                <TableCell align="center">
                  <Switch
                    size="small"
                    checked={pkg.is_active}
                    disabled={toggle.isPending}
                    onChange={(e) => toggle.mutate({ id: pkg.id, patch: { is_active: e.target.checked } })}
                  />
                </TableCell>
                <TableCell align="right">
                  <IconButton
                    size="small"
                    aria-label="Edit package"
                    onClick={() => setEditing(pkg)}
                  >
                    <EditOutlined fontSize="small" />
                  </IconButton>
                  <IconButton
                    size="small"
                    aria-label="Delete package"
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(pkg.id)}
                  >
                    <DeleteOutlined fontSize="small" />
                  </IconButton>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <PackageDialog open={creating} edit={null} onClose={() => setCreating(false)} />
      <PackageDialog open={editing !== null} edit={editing} onClose={() => setEditing(null)} />
    </Panel>
  );
}

export function BillingSettings() {
  const { data: settings } = useAdminSettings();

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Home", to: "/" }, { label: "Billing settings" }]}
        title="Billing settings"
        subtitle="Business values and standard packages for the prepaid journey."
      />
      <Box sx={{ mb: 3 }}>
        <PackagesTable />
      </Box>
      {settings ? <SettingsForm settings={settings} /> : <Loading />}
    </>
  );
}
