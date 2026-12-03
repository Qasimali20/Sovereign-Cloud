import CheckCircle from "@mui/icons-material/CheckCircle";
import { Box, Button, Card, CardContent, Divider, Stack, Typography } from "@mui/material";
import { useNavigate } from "react-router-dom";

import { rupeesWhole } from "../format";

export interface CostLine {
  label: string;
  monthly: number;
}

/** Create-time estimate built from the price book the API serves, so it is the figure metering bills. */
export function CostRail({
  lines,
  hoursPerMonth,
  submitLabel,
  submitting,
  disabled,
  cancelTo,
  onSubmit,
}: {
  lines: CostLine[];
  hoursPerMonth: number;
  submitLabel: string;
  submitting: boolean;
  disabled: boolean;
  cancelTo: string;
  onSubmit: () => void;
}) {
  const navigate = useNavigate();
  const monthly = lines.reduce((sum, l) => sum + l.monthly, 0);
  return (
    <Card sx={{ position: "sticky", top: 88 }}>
      <CardContent sx={{ p: 2.5 }}>
        <Typography variant="body2" color="text.secondary">
          Estimated cost
        </Typography>
        <Typography sx={{ fontSize: 28, fontWeight: 600, color: "primary.dark", lineHeight: 1.3 }}>
          {rupeesWhole(monthly)}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          per month · Rs {(monthly / hoursPerMonth).toFixed(2)}/hour
        </Typography>
        <Divider sx={{ mb: 1 }} />
        {lines.map((l) => (
          <Stack key={l.label} direction="row" sx={{ justifyContent: "space-between", py: 0.4 }}>
            <Typography variant="body2">{l.label}</Typography>
            <Typography variant="body2" sx={{ fontFamily: "ui-monospace, Menlo, monospace" }}>
              {rupeesWhole(l.monthly)}
            </Typography>
          </Stack>
        ))}
        <Button
          fullWidth
          variant="contained"
          sx={{ mt: 2 }}
          startIcon={<CheckCircle />}
          disabled={disabled || submitting}
          onClick={onSubmit}
        >
          {submitting ? "Creating…" : submitLabel}
        </Button>
        <Button fullWidth sx={{ mt: 0.5 }} onClick={() => navigate(cancelTo)}>
          Cancel
        </Button>
        <Box sx={{ mt: 1 }}>
          <Typography variant="caption" color="text.secondary">
            Estimate excludes network egress and taxes. Metered every minute while running.
          </Typography>
        </Box>
      </CardContent>
    </Card>
  );
}
