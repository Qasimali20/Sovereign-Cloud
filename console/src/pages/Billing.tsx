import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined";
import ShieldOutlined from "@mui/icons-material/ShieldOutlined";
import StorageOutlined from "@mui/icons-material/StorageOutlined";
import WorkOutlineOutlined from "@mui/icons-material/WorkOutlineOutlined";
import { Box, Card, CardContent, Divider, Grid, Stack, Typography } from "@mui/material";
import type { ReactNode } from "react";

import { useUsage } from "../api/hooks";
import { billTiers, ProportionBar, TierLegend } from "../components/BillSummary";
import { IconTile, Loading, PageHeader } from "../components/ui";
import { billingPeriod, count, hours, rupees } from "../format";
import { useProject } from "../project";
import { brand } from "../theme";

function Line({ name, detail, amount }: { name: string; detail: string; amount: number }) {
  return (
    <>
      <Stack direction="row" sx={{ justifyContent: "space-between", py: 1 }}>
        <Box>
          <Typography sx={{ fontSize: 14.5 }}>{name}</Typography>
          <Typography variant="caption" color="text.secondary">
            {detail}
          </Typography>
        </Box>
        <Typography sx={{ fontWeight: 600, whiteSpace: "nowrap" }}>{rupees(amount)}</Typography>
      </Stack>
      <Divider />
    </>
  );
}

function TierCard({
  icon,
  title,
  subtitle,
  total,
  children,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  total: number;
  children: ReactNode;
}) {
  return (
    <Card sx={{ mb: 2 }}>
      <CardContent sx={{ p: 2.5 }}>
        <Stack direction="row" sx={{ alignItems: "center", gap: 1.5, mb: 1 }}>
          <IconTile>{icon}</IconTile>
          <Box sx={{ flex: 1 }}>
            <Typography variant="h6">{title}</Typography>
            <Typography variant="caption" color="text.secondary">
              {subtitle}
            </Typography>
          </Box>
          <Typography sx={{ fontWeight: 700, fontSize: 18 }}>{rupees(total)}</Typography>
        </Stack>
        {children}
      </CardContent>
    </Card>
  );
}

export function Billing() {
  const { project } = useProject();
  const { data: usage } = useUsage(project?.id ?? "");
  if (!usage) return <Loading />;
  const tiers = billTiers(usage);
  const charge = (tier: string) => usage.platform_charges.find((c) => c.tier === tier);
  const network = charge("network_security");
  const core = charge("core_compute");
  const compute = Object.values(usage.compute);

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Home", to: "/" }, { label: "Billing" }]}
        title="Billing & consumption"
        subtitle={`Billing period ${billingPeriod(usage.period.start, usage.period.end)} · project ${project?.name}`}
      />
      <Card sx={{ bgcolor: brand.hero, color: brand.heroText, border: "none", mb: 2 }}>
        <CardContent sx={{ p: 3 }}>
          <Stack direction="row" sx={{ alignItems: "center", gap: 1, color: brand.heroMuted }}>
            <ReceiptLongOutlined fontSize="small" />
            <Typography variant="body2">Estimated charges this period</Typography>
          </Stack>
          <Typography sx={{ fontSize: 36, fontWeight: 700, color: brand.green }}>{rupees(usage.total)}</Typography>
          <Typography variant="body2" sx={{ color: brand.heroSubtle, mb: 2 }}>
            One bill — networking, compute and AI, consolidated.
          </Typography>
          <ProportionBar tiers={tiers} />
          <Stack direction="row" sx={{ flexWrap: "wrap", columnGap: 3 }}>
            <TierLegend tiers={tiers} inverse />
          </Stack>
        </CardContent>
      </Card>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 6 }}>
          {network && (
            <TierCard icon={<ShieldOutlined />} title={network.name} subtitle="Before the machines — the edge your traffic passes through" total={network.total}>
              {network.lines.map((l) => (
                <Line key={l.name} name={l.name} detail={l.detail} amount={l.monthly} />
              ))}
            </TierCard>
          )}
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          {core && (
            <TierCard icon={<StorageOutlined />} title={core.name} subtitle="The machines themselves — Kubernetes and the nodes running your environment" total={core.total}>
              {core.lines.map((l) => (
                <Line key={l.name} name={l.name} detail={l.detail} amount={l.monthly} />
              ))}
            </TierCard>
          )}
          <TierCard icon={<WorkOutlineOutlined />} title="Workloads" subtitle="Inside the machines — what you actually run, metered live" total={usage.workloads.total}>
            <Line
              name="Compute & database usage"
              detail={`${hours(compute.reduce((s, c) => s + c.vcpu_hours, 0))} vCPU-hours · ${hours(
                compute.reduce((s, c) => s + c.memory_gb_hours, 0),
              )} GB-hours (VMs, managed PostgreSQL and vector databases)`}
              amount={usage.workloads.compute}
            />
            <Line name="Private LLM inference" detail="per token, across model endpoints" amount={usage.workloads.llm} />
            <Box sx={{ mt: 1.5, p: 1.5, borderRadius: 1.5, bgcolor: brand.greenSoft }}>
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
                LLM inference — tokens consumed
              </Typography>
              <Stack direction="row" sx={{ gap: 4 }}>
                {[
                  [count(usage.tokens.input + usage.tokens.output), "total tokens"],
                  [count(usage.tokens.input), "input"],
                  [count(usage.tokens.output), "output"],
                  [rupees(usage.tokens.cost), "billed"],
                ].map(([v, l]) => (
                  <Box key={l}>
                    <Typography sx={{ fontWeight: 700, fontSize: 18 }}>{v}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {l}
                    </Typography>
                  </Box>
                ))}
              </Stack>
            </Box>
          </TierCard>
        </Grid>
      </Grid>
    </>
  );
}
