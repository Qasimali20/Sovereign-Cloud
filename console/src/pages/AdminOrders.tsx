import DownloadOutlined from "@mui/icons-material/DownloadOutlined";
import {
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
  Typography,
} from "@mui/material";
import { useState } from "react";

import { ORDER_STATUS_LABEL, type OrderStatus } from "../api/billing";
import {
  exportOrdersCsv,
  type OrderFilters,
  useAdminOrders,
  useReopenOrder,
} from "../api/adminBilling";
import { useMe } from "../api/hooks";
import { Loading, PageHeader, Panel } from "../components/ui";
import { dateTime, relativeTime } from "../format";
import { brand } from "../theme";

const STATUS_BG: Record<OrderStatus, { color: string; bg: string }> = {
  awaiting_payment: { color: brand.warnText, bg: brand.warnBg },
  under_review: { color: brand.warnText, bg: brand.warnBg },
  approved: { color: brand.okText, bg: brand.greenSoft },
  balance_credited: { color: brand.okText, bg: brand.greenSoft },
  rejected: { color: brand.errText, bg: brand.errBg },
  cancelled: { color: brand.inkSoft, bg: brand.muted },
};

export function AdminOrders() {
  const { data: me } = useMe();
  const allowed = Boolean(me?.is_platform_admin);
  const [filters, setFilters] = useState<OrderFilters>({});
  const { data: orders, isLoading } = useAdminOrders(filters);
  const reopen = useReopenOrder();
  const [downloading, setDownloading] = useState(false);

  if (!me) return <Loading />;
  if (!allowed)
    return <PageHeader title="Orders" subtitle="Only TMC platform operators can view all orders." />;

  const set = (k: keyof OrderFilters) => (v: string) =>
    setFilters((f) => ({ ...f, [k]: v || undefined }));

  const download = async () => {
    setDownloading(true);
    try {
      await exportOrdersCsv(filters);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Orders"
        subtitle="Every top-up order across all customers. Filter, export, and reopen lapsed orders."
        action={
          <Button
            variant="outlined"
            startIcon={<DownloadOutlined />}
            disabled={downloading || !orders?.length}
            onClick={download}
          >
            {downloading ? "Exporting…" : "Export CSV"}
          </Button>
        }
      />
      <Panel>
        <Stack direction="row" sx={{ gap: 1.5, mb: 2, flexWrap: "wrap" }}>
          <TextField
            select
            size="small"
            label="Status"
            value={filters.status ?? ""}
            onChange={(e) => set("status")(e.target.value)}
            sx={{ minWidth: 170 }}
          >
            <MenuItem value="">All statuses</MenuItem>
            {(Object.keys(ORDER_STATUS_LABEL) as OrderStatus[]).map((s) => (
              <MenuItem key={s} value={s}>
                {ORDER_STATUS_LABEL[s]}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            size="small"
            label="Payment method"
            value={filters.payment_method ?? ""}
            onChange={(e) => set("payment_method")(e.target.value)}
            sx={{ minWidth: 170 }}
          >
            <MenuItem value="">All methods</MenuItem>
            <MenuItem value="bank_transfer">Bank transfer</MenuItem>
            <MenuItem value="pay_order">Pay order</MenuItem>
          </TextField>
          <TextField
            size="small"
            label="Customer ID"
            placeholder="TMC-C-000123"
            value={filters.customer_id ?? ""}
            onChange={(e) => set("customer_id")(e.target.value)}
            sx={{ minWidth: 170 }}
          />
        </Stack>

        {isLoading || !orders ? (
          <Loading />
        ) : orders.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            No orders match these filters.
          </Typography>
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Order</TableCell>
                <TableCell>Customer</TableCell>
                <TableCell>Type</TableCell>
                <TableCell>Method</TableCell>
                <TableCell align="right">Total</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Placed</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {orders.map((o) => {
                const s = STATUS_BG[o.status];
                return (
                  <TableRow key={o.id} hover>
                    <TableCell sx={{ fontWeight: 500 }}>{o.order_number}</TableCell>
                    <TableCell>
                      {o.organization?.name ?? "—"}
                      <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                        {o.organization?.customer_id ?? "—"}
                      </Typography>
                    </TableCell>
                    <TableCell>{o.type}</TableCell>
                    <TableCell>{o.payment_method === "bank_transfer" ? "Bank transfer" : "Pay order"}</TableCell>
                    <TableCell align="right">{o.total}</TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={ORDER_STATUS_LABEL[o.status]}
                        sx={{ bgcolor: s.bg, color: s.color, fontWeight: 600 }}
                      />
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" title={dateTime(o.created_at)}>
                        {relativeTime(o.created_at)}
                      </Typography>
                    </TableCell>
                    <TableCell align="right">
                      {o.status === "cancelled" && (
                        <Button size="small" disabled={reopen.isPending} onClick={() => reopen.mutate(o.id)}>
                          Reopen
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Panel>
    </>
  );
}
