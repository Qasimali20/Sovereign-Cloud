import InboxOutlined from "@mui/icons-material/InboxOutlined";
import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useState } from "react";

import { type QueueOrder, type ReviewAction, usePaymentsQueue, useReviewAction } from "../api/adminBilling";
import { ApiError, downloadFile } from "../api/client";
import { EmptyState, KeyValues, Loading, PageHeader, Panel } from "../components/ui";
import { dateTime, relativeTime, rupees } from "../format";
import { brand } from "../theme";

function duration(seconds: number): string {
  const abs = Math.abs(seconds);
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function Countdown({ order }: { order: QueueOrder }) {
  if (order.seconds_to_deadline === undefined) return null;
  const overdue = order.seconds_to_deadline < 0;
  const label = overdue ? `Overdue by ${duration(order.seconds_to_deadline)}` : `Due in ${duration(order.seconds_to_deadline)}`;
  const style = order.escalated
    ? { bg: brand.errBg, color: brand.errText }
    : { bg: brand.warnBg, color: brand.warnText };
  return <Chip size="small" label={label} sx={{ bgcolor: style.bg, color: style.color, fontWeight: 600 }} />;
}

/** A review action that needs a short reason/amount before it is sent. */
function ReasonDialog({
  open,
  title,
  label,
  confirmLabel,
  numeric,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  label: string;
  confirmLabel: string;
  numeric?: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: (value: string) => void;
}) {
  const [value, setValue] = useState("");
  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <TextField
          autoFocus
          fullWidth
          multiline={!numeric}
          minRows={numeric ? 1 : 3}
          type={numeric ? "number" : "text"}
          label={label}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          sx={{ mt: 1 }}
        />
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant="contained" disabled={busy || !value.trim()} onClick={() => onConfirm(value.trim())}>
          {confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function ProofPanel({ order }: { order: QueueOrder }) {
  const review = useReviewAction();
  const [dialog, setDialog] = useState<"reject" | "partial" | "request-info" | null>(null);
  const proof = order.proof;

  const act = (action: ReviewAction, body?: unknown) =>
    review.mutate({ orderId: order.id, action, body }, { onSuccess: () => setDialog(null) });

  return (
    <Panel
      sx={{ borderLeft: `3px solid ${order.escalated ? brand.errText : brand.line}` }}
      title={
        <Stack direction="row" sx={{ alignItems: "center", gap: 1.5, flexWrap: "wrap" }}>
          <span>{order.order_number}</span>
          <Countdown order={order} />
        </Stack>
      }
      subtitle={
        order.organization
          ? `${order.organization.name} · ${order.organization.customer_id ?? "no Customer ID"}`
          : undefined
      }
      action={<Typography sx={{ fontWeight: 700, fontSize: 20 }}>{order.total}</Typography>}
    >
      {review.isError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {review.error instanceof ApiError ? review.error.message : "Action failed."}
        </Alert>
      )}

      {order.duplicate_reference && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          This transaction reference also appears on another order. Check you are not crediting the same
          payment twice.
        </Alert>
      )}

      <KeyValues
        items={[
          ["Payment method", order.payment_method === "bank_transfer" ? "Bank transfer" : "Pay order"],
          ["Order type", order.type === "standard" ? "Standard package" : "Custom"],
          ["Placed", relativeTime(order.created_at)],
          ["Order total", order.total],
          ["Net / tax", `${rupees(order.net_paisa / 100)} + ${rupees(order.tax_paisa / 100)}`],
        ]}
      />

      {proof ? (
        <Box sx={{ mt: 2, p: 2, borderRadius: 1.5, bgcolor: brand.muted }}>
          <Typography sx={{ fontWeight: 600, mb: 1.5 }}>Customer's proof</Typography>
          <KeyValues
            items={[
              ["Reference", proof.reference],
              ["Amount paid", rupees(proof.amount_paisa / 100)],
              ["Withholding", proof.wht_amount_paisa ? rupees(proof.wht_amount_paisa / 100) : "—"],
              ["Bank", proof.bank || "—"],
              ["Submitted", dateTime(proof.created_at)],
            ]}
          />
          {proof.files.length > 0 ? (
            <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1, mt: 1.5 }}>
              {proof.files.map((key, i) => (
                <Button
                  key={key}
                  size="small"
                  variant="outlined"
                  onClick={() => downloadFile(`/billing/orders/${order.id}/proof-files/${key}`, key)}
                >
                  Attachment {i + 1}
                </Button>
              ))}
            </Stack>
          ) : (
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5 }}>
              No files attached.
            </Typography>
          )}
          {proof.note && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
              Note: {proof.note}
            </Typography>
          )}
          {order.proofs && order.proofs.length > 1 && (
            <>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 2, mb: 0.5 }}>
                Earlier proofs on this order
              </Typography>
              <Stack sx={{ gap: 0.5 }}>
                {order.proofs.slice(1).map((p) => (
                  <Typography key={p.id} variant="body2" color="text.secondary">
                    {rupees(p.amount_paisa / 100)} · ref {p.reference} · {p.status} · {dateTime(p.created_at)}
                  </Typography>
                ))}
              </Stack>
            </>
          )}
        </Box>
      ) : (
        <Alert severity="info" sx={{ mt: 2 }}>
          No proof has been uploaded yet.
        </Alert>
      )}

      {order.type === "custom" && order.lines && order.lines.length > 0 && (
        <Box sx={{ mt: 2 }}>
          <Typography variant="caption" color="text.secondary">
            Custom lines
          </Typography>
          {order.lines.map((l, i) => (
            <Typography key={i} variant="body2">
              {l.model_id}: {l.input_tokens.toLocaleString()} in / {l.output_tokens.toLocaleString()} out ·{" "}
              {rupees(l.line_total_paisa / 100)}
            </Typography>
          ))}
        </Box>
      )}

      <Divider sx={{ my: 2 }} />
      <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap" }}>
        <Button
          variant="contained"
          disabled={review.isPending || !proof}
          onClick={() => act("approve")}
        >
          Approve & credit
        </Button>
        <Button color="error" disabled={review.isPending} onClick={() => setDialog("reject")}>
          Reject
        </Button>
        <Button disabled={review.isPending} onClick={() => setDialog("partial")}>
          Mark partial
        </Button>
        <Button disabled={review.isPending} onClick={() => setDialog("request-info")}>
          Request information
        </Button>
      </Stack>

      <ReasonDialog
        open={dialog === "reject"}
        title={`Reject ${order.order_number}`}
        label="Reason (shown to the customer)"
        confirmLabel="Reject"
        busy={review.isPending}
        onClose={() => setDialog(null)}
        onConfirm={(reason) => act("reject", { reason })}
      />
      <ReasonDialog
        open={dialog === "partial"}
        title={`Mark ${order.order_number} partial`}
        label="Amount received (Rs)"
        confirmLabel="Record part payment"
        numeric
        busy={review.isPending}
        onClose={() => setDialog(null)}
        onConfirm={(value) => act("partial", { received_paisa: Math.round(Number(value) * 100) })}
      />
      <ReasonDialog
        open={dialog === "request-info"}
        title={`Ask the customer about ${order.order_number}`}
        label="What do you need from them?"
        confirmLabel="Send request"
        busy={review.isPending}
        onClose={() => setDialog(null)}
        onConfirm={(message) => act("request-info", { message })}
      />
    </Panel>
  );
}

export function Payments() {
  const { data: queue } = usePaymentsQueue();
  if (!queue) return <Loading />;

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Home", to: "/" }, { label: "Payments" }]}
        title="Payment verification"
        subtitle="Prepaid top-ups awaiting review, longest-waiting first."
      />
      {queue.length === 0 ? (
        <Panel>
          <EmptyState
            icon={<InboxOutlined />}
            title="Nothing to review"
            body="New payment proofs appear here as customers submit them."
          />
        </Panel>
      ) : (
        <Stack sx={{ gap: 0 }}>
          <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1.5, color: "text.secondary" }}>
            <ReceiptLongOutlined fontSize="small" />
            <Typography variant="body2">
              {queue.length} order{queue.length === 1 ? "" : "s"} awaiting verification
            </Typography>
          </Stack>
          {queue.map((order) => (
            <ProofPanel key={order.id} order={order} />
          ))}
        </Stack>
      )}
    </>
  );
}
