import Add from "@mui/icons-material/Add";
import ArrowForward from "@mui/icons-material/ArrowForward";
import CloudOutlined from "@mui/icons-material/CloudOutlined";
import Public from "@mui/icons-material/Public";
import { Box, Button, Card, CardActionArea, CardContent, Grid, Link, Stack, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";

import { useCatalog, useMe, useResources, useUsage } from "../api/hooks";
import { billTiers, ProportionBar, TierLegend } from "../components/BillSummary";
import { IconTile } from "../components/ui";
import { count, hours, rupees } from "../format";
import { useProject } from "../project";
import { ALL_SERVICES, DB_SERVICE, LLM_SERVICE, PINNED, VECTOR_SERVICE, VM_SERVICE } from "../services";
import { brand } from "../theme";

/** A count on Home. With `to`, the whole card opens that list (keyboard-accessible, real link). */
function CountTile({ value, label, icon, to }: { value: ReactNode; label: string; icon: ReactNode; to?: string }) {
  const content = (
    <CardContent sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
      <Box>
        <Typography
          sx={{
            // Long text values (the region name) get a smaller size so they stay on one line.
            fontSize: typeof value === "string" && value.length > 4 ? 24 : 30,
            fontWeight: 600,
            color: "primary.dark",
            lineHeight: 1.25,
            whiteSpace: "nowrap",
          }}
        >
          {value}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {label}
        </Typography>
      </Box>
      <IconTile>{icon}</IconTile>
    </CardContent>
  );
  return (
    <Card
      sx={{
        height: "100%",
        transition: "border-color 120ms, box-shadow 120ms",
        ...(to && { "&:hover": { borderColor: "primary.main", boxShadow: "0 2px 8px rgba(0,44,39,0.08)" } }),
      }}
    >
      {to ? (
        <CardActionArea component={RouterLink} to={to} aria-label={`Open ${label.toLowerCase()}`} sx={{ height: "100%" }}>
          {content}
        </CardActionArea>
      ) : (
        content
      )}
    </Card>
  );
}

function Metric({ value, label }: { value: string; label: string }) {
  return (
    <Box>
      <Typography sx={{ fontSize: 20, fontWeight: 600 }}>{value}</Typography>
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
    </Box>
  );
}

export function Home() {
  const { project } = useProject();
  const pid = project?.id ?? "";
  const { data: me } = useMe();
  const { data: catalog } = useCatalog();
  const { data: usage } = useUsage(pid);
  const vms = useResources(pid, "vm").data;
  const dbs = useResources(pid, "database").data;
  const vdbs = useResources(pid, "vectordb").data;
  const llms = useResources(pid, "llm").data;
  const tiers = usage ? billTiers(usage) : [];

  return (
    <>
      <Typography variant="h4" component="h1" sx={{ mb: 0.5 }}>
        Welcome, {me?.name.split(" ")[0] ?? ""}
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        Project <b>{project?.name}</b> — your sovereign cloud on TMC infrastructure.
      </Typography>

      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid size={{ xs: 6, sm: 4, lg: 2.4 }}>
          <CountTile value={vms?.length ?? "–"} label="Virtual machines" icon={<VM_SERVICE.icon />} to="/vms" />
        </Grid>
        <Grid size={{ xs: 6, sm: 4, lg: 2.4 }}>
          <CountTile value={dbs?.length ?? "–"} label="Managed databases" icon={<DB_SERVICE.icon />} to="/databases" />
        </Grid>
        <Grid size={{ xs: 6, sm: 4, lg: 2.4 }}>
          <CountTile value={vdbs?.length ?? "–"} label="Vector databases" icon={<VECTOR_SERVICE.icon />} to="/vector-databases" />
        </Grid>
        <Grid size={{ xs: 6, sm: 6, lg: 2.4 }}>
          <CountTile value={llms?.length ?? "–"} label="Model endpoints" icon={<LLM_SERVICE.icon />} to="/llm" />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 2.4 }}>
          <CountTile value={catalog?.region.id ?? "–"} label="Region" icon={<Public />} />
        </Grid>
      </Grid>

      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ p: 3 }}>
          <Grid container spacing={3}>
            <Grid size={{ xs: 12, md: 6 }} sx={{ borderRight: { md: `1px solid ${brand.line}` }, pr: { md: 3 } }}>
              <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
                <Typography variant="h6">Cost & usage</Typography>
                <Link component={RouterLink} to="/billing" underline="hover" sx={{ fontSize: 13, fontWeight: 600 }}>
                  View full bill →
                </Link>
              </Stack>
              <Typography sx={{ fontSize: 32, fontWeight: 600, color: "primary.dark", mt: 0.5 }}>
                {usage ? rupees(usage.total) : "–"}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Estimated charges this billing period
              </Typography>
              {usage && (
                <>
                  <ProportionBar tiers={tiers} />
                  <TierLegend tiers={tiers} />
                </>
              )}
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <Typography variant="overline" color="text.secondary">
                Metered consumption this period
              </Typography>
              <Grid container spacing={2} sx={{ mt: 0.5 }}>
                <Grid size={6}>
                  <Metric value={usage ? hours(usage.totals.vcpu_hours) : "–"} label="vCPU-hours" />
                </Grid>
                <Grid size={6}>
                  <Metric value={usage ? hours(usage.totals.memory_gb_hours) : "–"} label="Memory (GB-hours)" />
                </Grid>
                <Grid size={6}>
                  <Metric value={usage ? hours(usage.totals.storage_gb_hours) : "–"} label="Storage (GB-hours)" />
                </Grid>
                <Grid size={6}>
                  <Metric value={usage ? count(usage.totals.tokens) : "–"} label="LLM tokens consumed" />
                </Grid>
              </Grid>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 2 }}>
                Metered live · billed while running for compute and per token for AI inference.
              </Typography>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      <Typography variant="h6" sx={{ mb: 1.5 }}>
        Quick create
      </Typography>
      <Grid container spacing={2} sx={{ mb: 3 }}>
        {PINNED.map((s) => (
          <Grid key={s.slug} size={{ xs: 12, sm: 6, lg: 3 }}>
            <Card sx={{ borderColor: brand.green, borderWidth: 1.5, height: "100%" }}>
              <CardActionArea component={RouterLink} to={`${s.route}/new`} sx={{ height: "100%" }}>
                <CardContent sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                  <IconTile>
                    <s.icon />
                  </IconTile>
                  <Box sx={{ flex: 1 }}>
                    <Typography sx={{ fontWeight: 600 }}>{s.name}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {s.tagline}
                    </Typography>
                  </Box>
                  <Add color="primary" />
                </CardContent>
              </CardActionArea>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Card sx={{ bgcolor: brand.hero, color: brand.heroText, border: "none" }}>
        <CardContent sx={{ display: "flex", alignItems: "center", gap: 2, p: 2.5, "&:last-child": { pb: 2.5 } }}>
          <CloudOutlined sx={{ fontSize: 32 }} />
          <Box sx={{ flex: 1 }}>
            <Typography sx={{ fontWeight: 600 }}>Explore the full catalogue</Typography>
            <Typography variant="body2" sx={{ color: brand.heroMuted }}>
              {ALL_SERVICES.length} sovereign services across infrastructure, data, AI and operations.
            </Typography>
          </Box>
          <Button variant="contained" component={RouterLink} to="/products" endIcon={<ArrowForward />}>
            All products
          </Button>
        </CardContent>
      </Card>
    </>
  );
}
