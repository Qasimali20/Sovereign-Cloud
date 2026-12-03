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

export function billTiers(usage: Usage): BillTier[] {
  const charge = (tier: string) => usage.platform_charges.find((c) => c.tier === tier);
  const network = charge("network_security");
  const core = charge("core_compute");
  return [
    { id: "network_security", name: network?.name ?? "Network & security", amount: network?.total ?? 0, color: brand.sage },
    { id: "core_compute", name: core?.name ?? "Core compute", amount: core?.total ?? 0, color: brand.green },
    { id: "workloads", name: "Workloads", amount: usage.workloads.total, color: brand.amber, live: true },
  ];
}

export function ProportionBar({ tiers, height = 10 }: { tiers: BillTier[]; height?: number }) {
  const total = tiers.reduce((s, t) => s + t.amount, 0) || 1;
  return (
    <Box sx={{ display: "flex", height, borderRadius: height, overflow: "hidden", bgcolor: "#EEF1F0" }}>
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
          <Typography variant="body2" sx={{ color: inverse ? "#D7E5E0" : "text.secondary" }}>
            {t.name}
            {t.live ? " · live" : ""}{" "}
            <Box component="span" sx={{ fontWeight: 600, color: inverse ? "#fff" : brand.ink }}>
              {t.amount >= 1000 ? rupeesWhole(t.amount) : rupees(t.amount)}
            </Box>
          </Typography>
        </Stack>
      ))}
    </Stack>
  );
}
