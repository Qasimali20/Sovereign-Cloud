// The public pricing page (/pricing). Four prepaid packages that react to a usage slider, a comparison
// table, a custom top-up row, per-token model prices and how payment works.
// Figures are indicative and tax-inclusive; see pricing.ts. [MINIMUM] and [STEP] on the custom top-up are
// placeholders pending Product + Finance (handover open items).

import HelpOutlineOutlined from "@mui/icons-material/HelpOutlineOutlined";
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Container,
  Divider,
  Grid,
  InputAdornment,
  Slider,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useMemo, useState } from "react";
import { Link as RouterLink } from "react-router-dom";

import { usePricing } from "../api/pricing";
import { COST_PER_REQUEST, PACKAGES, type Package } from "../pricing";
import { count, rupees, rupeesWhole } from "../format";
import { SiteHeader, SiteFooter } from "../components/SiteChrome";

const STOPS = [1000, 2500, 5000, 10000, 25000, 50000, 100000, 250000, 500000];
const DEFAULT_INDEX = 5; // 50,000 requests a month
const DAYS_PER_MONTH = 30.4;
const BASE_INPUT_RATE = 55; // Rs per million input tokens, used for the effective-rate column

/** Round to three significant figures, e.g. 25,641 -> 25,600. */
function sig3(n: number): number {
  if (n === 0) return 0;
  const digits = Math.ceil(Math.log10(Math.abs(n)));
  const factor = 10 ** (3 - digits);
  return Math.round(n * factor) / factor;
}

function requestsFor(pkg: Package): number {
  return sig3(pkg.credit / COST_PER_REQUEST);
}

function effectiveRate(pkg: Package): number {
  return (BASE_INPUT_RATE * pkg.pay) / pkg.credit;
}

/** How long a package's credit lasts at the chosen monthly estimate. */
function lastsLabel(credit: number, monthly: number): string {
  if (monthly <= 0) return "";
  const months = credit / monthly;
  if (months >= 24) return "Lasts 2 years or more";
  if (months >= 1.05) return `Lasts about ${months.toFixed(1)} months`;
  if (months >= 0.95) return "Lasts about one month";
  const days = months * DAYS_PER_MONTH;
  if (days < 7) {
    const d = Math.max(1, Math.round(days));
    return `Lasts about ${d} day${d === 1 ? "" : "s"}`;
  }
  const w = Math.round(days / 7);
  return `Lasts about ${w} week${w === 1 ? "" : "s"}`;
}

function PackageCard({ pkg, highlighted, monthly }: { pkg: Package; highlighted: boolean; monthly: number }) {
  return (
    <Card
      sx={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        position: "relative",
        borderWidth: highlighted ? 2 : 1,
        borderColor: highlighted ? "primary.main" : "divider",
      }}
    >
      <CardContent sx={{ p: 3, flex: 1 }}>
        <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", mb: 0.5 }}>
          <Typography variant="h3">{pkg.name}</Typography>
          {pkg.recommended && <Chip size="small" color="success" label="Recommended" />}
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {pkg.blurb}
        </Typography>
        <Typography variant="metric" component="p">
          {rupeesWhole(pkg.pay)}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          {rupeesWhole(pkg.credit)} credit{pkg.bonusPct > 0 ? ` · +${pkg.bonusPct}% bonus` : " · no bonus"}
        </Typography>
        <Stack sx={{ gap: 0.5, mb: 2 }}>
          <Typography variant="caption" color="text.secondary" sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
            About {count(requestsFor(pkg))} chat requests
            <Tooltip title="Assumes one chat request on Qwen3.6 35B = 2,000 input + 500 output tokens = Rs 0.195.">
              <HelpOutlineOutlined sx={{ fontSize: 15 }} />
            </Tooltip>
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Effective input rate Rs {effectiveRate(pkg).toFixed(1)} / 1M
          </Typography>
          <Typography variant="caption" sx={{ color: "primary.dark", fontWeight: 600 }}>
            At your estimate: {lastsLabel(pkg.credit, monthly)}
          </Typography>
        </Stack>
      </CardContent>
      <Box sx={{ p: 3, pt: 0 }}>
        <Button component={RouterLink} to={`/signup?plan=${pkg.id}`} fullWidth variant="contained">
          Buy {pkg.name}
        </Button>
      </Box>
    </Card>
  );
}

function CustomTopUp() {
  const [amount, setAmount] = useState("");
  return (
    <Card sx={{ mt: 2.5 }}>
      <CardContent sx={{ p: 3 }}>
        <Grid container spacing={2} sx={{ alignItems: "flex-end" }}>
          <Grid size={{ xs: 12, sm: 7 }}>
            <Typography variant="h4" sx={{ mb: 0.5 }}>
              Build a custom top-up
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Prefer a specific amount? Enter it and we'll create a proforma invoice. Minimum and step are
              confirmed at checkout.
            </Typography>
          </Grid>
          <Grid size={{ xs: 12, sm: 3 }}>
            <TextField
              label="Amount"
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              slotProps={{ input: { startAdornment: <InputAdornment position="start">Rs</InputAdornment> } }}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 2 }}>
            <Button
              component={RouterLink}
              to={amount ? `/signup?plan=custom&amount=${amount}` : "/signup?plan=custom"}
              variant="outlined"
              color="secondary"
              fullWidth
            >
              Build
            </Button>
          </Grid>
        </Grid>
      </CardContent>
    </Card>
  );
}

function ModelPrices() {
  const { data } = usePricing();
  const models = data?.models ?? [];
  if (models.length === 0) return null;
  return (
    <Box sx={{ mt: 6 }}>
      <Typography variant="h2" sx={{ mb: 2 }}>
        Per-token model prices
      </Typography>
      <Card>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Model</TableCell>
              <TableCell>Type</TableCell>
              <TableCell align="right">Input / 1M tokens</TableCell>
              <TableCell align="right">Output / 1M tokens</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {models.map((m) => (
              <TableRow key={m.id}>
                <TableCell>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {m.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {m.params}
                  </Typography>
                </TableCell>
                <TableCell>{m.kind === "embedding" ? "Embedding" : "Chat"}</TableCell>
                <TableCell align="right">{rupees(m.input_per_million)}</TableCell>
                <TableCell align="right">{m.kind === "embedding" ? "—" : rupees(m.output_per_million)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </Box>
  );
}

const STEPS = [
  { title: "Choose a package", body: "Sign up, activate your account, then pick a package or build a custom top-up. You get an order number and a proforma invoice." },
  { title: "Pay by bank transfer or pay order", body: "Pay TMC and upload your receipt or pay-order scan with the reference. Corporate buyers can get internal approval while the order waits." },
  { title: "Service goes live after verification", body: "TMC verifies the payment, usually within 24 hours. Your balance is credited and your API key is issued." },
];

function HowPayment() {
  return (
    <Box sx={{ mt: 7 }}>
      <Typography variant="h2" sx={{ mb: 3 }}>
        How payment works
      </Typography>
      <Grid container spacing={3}>
        {STEPS.map((s, i) => (
          <Grid size={{ xs: 12, md: 4 }} key={s.title}>
            <Stack direction="row" sx={{ gap: 2, alignItems: "flex-start" }}>
              <Box
                sx={{
                  flexShrink: 0,
                  width: 34,
                  height: 34,
                  borderRadius: "50%",
                  bgcolor: "rgba(138,196,65,0.18)",
                  color: "primary.dark",
                  fontWeight: 700,
                  display: "grid",
                  placeItems: "center",
                }}
              >
                {i + 1}
              </Box>
              <Box>
                <Typography sx={{ fontWeight: 600 }}>{s.title}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {s.body}
                </Typography>
              </Box>
            </Stack>
          </Grid>
        ))}
      </Grid>
    </Box>
  );
}

export function Pricing() {
  const [index, setIndex] = useState(DEFAULT_INDEX);
  const requests = STOPS[index] ?? 0;
  const monthly = requests * COST_PER_REQUEST;

  // The first package whose credit covers one month at this estimate gets the highlight.
  const covering = useMemo(() => PACKAGES.find((p) => p.credit >= monthly), [monthly]);

  return (
    <Box sx={{ bgcolor: "background.default", minHeight: "100vh" }}>
      <SiteHeader />
      <Container maxWidth="lg" sx={{ py: { xs: 6, md: 9 } }}>
        <Typography variant="h1" sx={{ fontSize: { xs: 28, md: 40 }, lineHeight: 1.1, mb: 1.5 }}>
          Prepaid pricing in rupees
        </Typography>
        <Typography variant="body1" color="text.secondary" sx={{ maxWidth: 560, mb: 4 }}>
          Top up a balance and draw it down as you go. All figures include 16% sales tax and assume one chat
          request on Qwen3.6 35B = 2,000 input + 500 output tokens.
        </Typography>

        {/* Usage slider + estimate */}
        <Card sx={{ mb: 4 }}>
          <CardContent sx={{ p: 3 }}>
            <Stack direction={{ xs: "column", sm: "row" }} sx={{ justifyContent: "space-between", alignItems: { sm: "baseline" }, gap: 1, mb: 1 }}>
              <Typography variant="h4">About how many chat requests a month?</Typography>
              <Typography variant="metric" component="p" sx={{ fontSize: 28 }}>
                {count(requests)}
              </Typography>
            </Stack>
            <Slider
              value={index}
              onChange={(_, v) => setIndex(v as number)}
              min={0}
              max={STOPS.length - 1}
              step={1}
              marks
              aria-label="Chat requests a month"
            />
            <Typography variant="body2" color="text.secondary">
              Estimated spend: <b>{rupees(monthly)} a month</b>.{" "}
              {covering ? (
                <>
                  {covering.name} covers this for about {(covering.credit / monthly).toFixed(1)} months.
                </>
              ) : (
                <>That is more than the Scale package covers. Build a custom top-up or talk to sales.</>
              )}
            </Typography>
          </CardContent>
        </Card>

        {/* Package cards */}
        <Grid container spacing={2.5}>
          {PACKAGES.map((pkg) => (
            <Grid size={{ xs: 12, sm: 6, md: 3 }} key={pkg.id}>
              <PackageCard pkg={pkg} highlighted={pkg.id === covering?.id} monthly={monthly} />
            </Grid>
          ))}
        </Grid>

        <CustomTopUp />

        {/* Compare all packages */}
        <Box component="details" sx={{ mt: 4, "& summary": { cursor: "pointer", fontWeight: 600, py: 1 } }}>
          <Box component="summary">Compare all packages</Box>
          <Card sx={{ mt: 1 }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Package</TableCell>
                  <TableCell align="right">You pay</TableCell>
                  <TableCell align="right">Credit you get</TableCell>
                  <TableCell align="right">Bonus</TableCell>
                  <TableCell align="right">Effective input rate / 1M</TableCell>
                  <TableCell align="right">About this many chat requests</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {PACKAGES.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {p.name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {p.blurb}
                      </Typography>
                    </TableCell>
                    <TableCell align="right">{rupeesWhole(p.pay)}</TableCell>
                    <TableCell align="right">{rupeesWhole(p.credit)}</TableCell>
                    <TableCell align="right">{p.bonusPct > 0 ? `+${p.bonusPct}%` : "—"}</TableCell>
                    <TableCell align="right">Rs {effectiveRate(p).toFixed(1)}</TableCell>
                    <TableCell align="right">{count(requestsFor(p))}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </Box>

        <ModelPrices />
        <HowPayment />

        <Divider sx={{ my: 6 }} />
        <Stack sx={{ alignItems: "center", textAlign: "center", gap: 2 }}>
          <Typography variant="h2">Spend you can govern</Typography>
          <Typography variant="body1" color="text.secondary" sx={{ maxWidth: 520 }}>
            Prepaid means no surprise bills: requests draw from your balance and stop at zero. Start with free
            trial credit on activation.
          </Typography>
          <Button component={RouterLink} to="/signup" variant="contained" size="large">
            Create an account
          </Button>
        </Stack>
      </Container>
      <SiteFooter />
    </Box>
  );
}
