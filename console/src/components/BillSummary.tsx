// The bill's three tiers, shared by Home and Billing so both always show the same total.

import { Box, Stack, Typography } from "@mui/material";

import type { Usage } from "../api/types";
import { rupees, rupeesWhole } from "../format";
import { brand } from "../theme";

export interface BillTier {
  id: string;
  name: string;
  amount: number;
  color: string;
  live?: boolean;
}

/** Fixed platform tiers appear only when the platform charges them; metered workloads always appear. */
export function billTiers(usage: Usage): BillTier[] {
  const colors: Record<string, string> = { network_security: brand.sage, core_compute: brand.green };
  const fixed = usage.platform_charges.map((c) => ({
    id: c.tier,
    name: c.name,
    amount: c.total,
    color: colors[c.tier] ?? brand.sage,
  }));
  return [...fixed, { id: "workloads", name: "Workloads", amount: usage.workloads.total, color: brand.amber, live: true }];
}

export function ProportionBar({ tiers, height = 10 }: { tiers: BillTier[]; height?: number }) {
  const total = tiers.reduce((s, t) => s + t.amount, 0) || 1;
  return (
    <Box sx={{ display: "flex", height, borderRadius: height, overflow: "hidden", bgcolor: brand.muted }}>
      {tiers.map((t) => (
        <Box
          key={t.id}
          title={`${t.name}: ${rupees(t.amount)}`}
          sx={{ width: `${(t.amount / total) * 100}%`, minWidth: t.amount > 0 ? 6 : 0, bgcolor: t.color }}
        />
      ))}
    </Box>
  );
}

export function TierLegend({ tiers, inverse = false }: { tiers: BillTier[]; inverse?: boolean }) {
  return (
    <Stack sx={{ gap: 0.5, mt: 1.5 }}>
      {tiers.map((t) => (
        <Stack key={t.id} direction="row" sx={{ alignItems: "center", gap: 1 }}>
          <Box sx={{ width: 9, height: 9, borderRadius: "50%", bgcolor: t.color }} />
          <Typography variant="body2" sx={{ color: inverse ? brand.heroSubtle : "text.secondary" }}>
            {t.name}
            {t.live ? " · live" : ""}{" "}
            <Box component="span" sx={{ fontWeight: 600, color: inverse ? brand.heroText : brand.ink }}>
              {t.amount >= 1000 ? rupeesWhole(t.amount) : rupees(t.amount)}
            </Box>
          </Typography>
        </Stack>
      ))}
    </Stack>
  );
}
