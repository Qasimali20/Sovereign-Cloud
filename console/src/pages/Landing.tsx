import BoltOutlined from "@mui/icons-material/BoltOutlined";
import DnsOutlined from "@mui/icons-material/DnsOutlined";
import PaymentsOutlined from "@mui/icons-material/PaymentsOutlined";
import PsychologyOutlined from "@mui/icons-material/PsychologyOutlined";
import VerifiedUserOutlined from "@mui/icons-material/VerifiedUserOutlined";
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Container,
  Divider,
  Grid,
  Link,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import type { SvgIconComponent } from "@mui/icons-material";
import { Link as RouterLink } from "react-router-dom";

import { usePricing } from "../api/pricing";
import { TmcLogo } from "../components/Brand";
import { ThemeToggle } from "../components/ThemeToggle";
import { rupees } from "../format";
import { brand } from "../theme";

function Header() {
  return (
    <Box
      component="header"
      sx={{
        position: "sticky",
        top: 0,
        zIndex: 10,
        bgcolor: brand.surface,
        borderBottom: `1px solid ${brand.line}`,
        backdropFilter: "saturate(180%) blur(6px)",
      }}
    >
      <Container maxWidth="lg">
        <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", py: 1.5 }}>
          <TmcLogo height={26} />
          <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
            <Button component="a" href="#products" color="inherit" sx={{ display: { xs: "none", sm: "inline-flex" } }}>
              Products
            </Button>
            <Button component="a" href="#pricing" color="inherit" sx={{ display: { xs: "none", sm: "inline-flex" } }}>
              Pricing
            </Button>
            <ThemeToggle />
            <Button component={RouterLink} to="/login" color="inherit">
              Log in
            </Button>
            <Button component={RouterLink} to="/signup" variant="contained">
              Get started
            </Button>
          </Stack>
        </Stack>
      </Container>
    </Box>
  );
}

function Hero() {
  return (
    <Box sx={{ bgcolor: brand.hero, color: brand.heroText }}>
      <Container maxWidth="lg" sx={{ py: { xs: 7, md: 11 } }}>
        <Chip
          label="Qwen model APIs & virtual machines"
          size="small"
          sx={{ bgcolor: "rgba(255,255,255,0.12)", color: brand.heroSubtle, mb: 3 }}
        />
        <Typography sx={{ fontSize: { xs: 34, md: 52 }, fontWeight: 700, lineHeight: 1.1, maxWidth: 820 }}>
          Sovereign AI infrastructure, hosted in Pakistan and billed in rupees.
        </Typography>
        <Typography sx={{ mt: 2.5, fontSize: { xs: 16, md: 19 }, color: brand.heroMuted, maxWidth: 680 }}>
          OpenAI-compatible Qwen endpoints and Ubuntu VMs on hardware you can reach, with transparent
          per-token pricing and local invoicing. No data leaves the country.
        </Typography>
        <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: 1.5, mt: 4 }}>
          <Button component={RouterLink} to="/signup" variant="contained" size="large">
            Get started
          </Button>
          <Button
            component="a"
            href="#contact"
            size="large"
            sx={{ color: brand.heroText, borderColor: "rgba(255,255,255,0.4)" }}
            variant="outlined"
          >
            Contact sales
          </Button>
        </Stack>
        <Typography variant="body2" sx={{ mt: 3, color: brand.heroSubtle }}>
          Prepaid, with a free trial credit on activation. Paid top-ups go live once TMC verifies your
          payment — usually within 24 hours.
        </Typography>
      </Container>
    </Box>
  );
}

function ProductCard({ icon: Icon, name, tagline, body }: { icon: SvgIconComponent; name: string; tagline: string; body: string }) {
  return (
    <Card sx={{ height: "100%" }}>
      <CardContent sx={{ p: 3 }}>
        <Box sx={{ color: brand.greenDark, mb: 1.5 }}>
          <Icon fontSize="large" />
        </Box>
        <Typography variant="h6">{name}</Typography>
        <Typography variant="body2" sx={{ color: brand.greenDark, fontWeight: 600, mb: 1 }}>
          {tagline}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {body}
        </Typography>
      </CardContent>
    </Card>
  );
}

function Products() {
  return (
    <Container maxWidth="lg" id="products" sx={{ py: { xs: 6, md: 9 } }}>
      <Typography variant="h4" sx={{ fontWeight: 700 }}>
        What you can run on TAP
      </Typography>
      <Typography color="text.secondary" sx={{ mt: 1, mb: 4, maxWidth: 640 }}>
        Version 1 covers LLM APIs and virtual machines. GPU instances and managed storage follow.
      </Typography>
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: 4 }}>
          <ProductCard
            icon={PsychologyOutlined}
            name="Qwen model APIs"
            tagline="OpenAI-compatible, billed per token"
            body="Private Qwen chat and embedding endpoints over a sovereign catalogue. Drop-in compatible with the OpenAI SDKs; pay only for the tokens you use."
          />
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <ProductCard
            icon={DnsOutlined}
            name="Virtual machines"
            tagline="Ubuntu on KubeVirt"
            body="Ubuntu VMs reachable over SSH within seconds of creation, sized to your workload and metered by the hour."
          />
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <ProductCard
            icon={BoltOutlined}
            name="GPU & storage"
            tagline="Coming soon"
            body="Dedicated GPU instances and persistent block, file and object storage, all on the same sovereign substrate."
          />
        </Grid>
      </Grid>
    </Container>
  );
}

function Pricing() {
  const { data } = usePricing();
  const packages = data?.packages ?? [];
  const models = data?.models ?? [];

  return (
    <Box id="pricing" sx={{ bgcolor: brand.greenTint, borderTop: `1px solid ${brand.line}`, borderBottom: `1px solid ${brand.line}` }}>
      <Container maxWidth="lg" sx={{ py: { xs: 6, md: 9 } }}>
        <Typography variant="h4" sx={{ fontWeight: 700 }}>
          Simple prepaid pricing
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 1, mb: 4, maxWidth: 640 }}>
          Top up a balance and draw it down as you go. All prices include 16% sales tax.
        </Typography>

        {packages.length > 0 && (
          <Grid container spacing={2.5} sx={{ mb: 5 }}>
            {packages.map((pkg) => (
              <Grid size={{ xs: 12, sm: 6, md: 4 }} key={pkg.id}>
                <Card sx={{ height: "100%", display: "flex", flexDirection: "column" }}>
                  <CardContent sx={{ p: 3, flex: 1 }}>
                    <Typography variant="h6">{pkg.name}</Typography>
                    <Typography sx={{ fontSize: 30, fontWeight: 700, mt: 1 }}>{pkg.price}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {pkg.credit} credit
                      {pkg.bonus_credit_paisa > 0 ? " (bonus included)" : ""}
                      {pkg.validity_days ? ` · valid ${pkg.validity_days} days` : ""}
                    </Typography>
                  </CardContent>
                  <Box sx={{ p: 3, pt: 0 }}>
                    <Button component={RouterLink} to={`/signup?plan=${pkg.id}`} fullWidth variant="contained">
                      Buy
                    </Button>
                  </Box>
                </Card>
              </Grid>
            ))}
          </Grid>
        )}

        <Typography variant="h6" sx={{ fontWeight: 700, mb: 1.5 }}>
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
                  <TableCell align="right">
                    {m.kind === "embedding" ? "—" : rupees(m.output_per_million)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </Container>
    </Box>
  );
}

function Step({ n, title, body }: { n: number; title: string; body: string }) {
  return (
    <Grid size={{ xs: 12, md: 4 }}>
      <Stack direction="row" sx={{ gap: 2, alignItems: "flex-start" }}>
        <Box
          sx={{
            flexShrink: 0,
            width: 34,
            height: 34,
            borderRadius: "50%",
            bgcolor: brand.greenSoft,
            color: brand.greenDark,
            fontWeight: 700,
            display: "grid",
            placeItems: "center",
          }}
        >
          {n}
        </Box>
        <Box>
          <Typography sx={{ fontWeight: 600 }}>{title}</Typography>
          <Typography variant="body2" color="text.secondary">
            {body}
          </Typography>
        </Box>
      </Stack>
    </Grid>
  );
}

function HowPayment() {
  return (
    <Container maxWidth="lg" sx={{ py: { xs: 6, md: 9 } }}>
      <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1 }}>
        <PaymentsOutlined sx={{ color: brand.greenDark }} />
        <Typography variant="h4" sx={{ fontWeight: 700 }}>
          How payment works
        </Typography>
      </Stack>
      <Typography color="text.secondary" sx={{ mt: 1, mb: 4, maxWidth: 640 }}>
        Activation is not instant: a person at TMC checks every payment. You will see the order wait under
        “Awaiting payment” until it clears.
      </Typography>
      <Grid container spacing={3}>
        <Step n={1} title="Choose a package" body="Sign up, activate your account, then pick a top-up or build a custom one. You get an order number and a proforma invoice." />
        <Step n={2} title="Pay by bank transfer or pay order" body="Pay TMC and upload your receipt or pay-order scan with the reference. Corporate buyers can get internal approval while the order waits." />
        <Step n={3} title="Service goes live after verification" body="TMC verifies the payment, usually within 24 hours. Your balance is credited and your API key is issued." />
      </Grid>
    </Container>
  );
}

function DocsFaq() {
  return (
    <Box id="contact" sx={{ bgcolor: brand.muted, borderTop: `1px solid ${brand.line}` }}>
      <Container maxWidth="lg" sx={{ py: { xs: 6, md: 9 } }}>
        <Grid container spacing={4}>
          <Grid size={{ xs: 12, md: 6 }}>
            <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1.5 }}>
              <VerifiedUserOutlined sx={{ color: brand.greenDark }} />
              <Typography variant="h5" sx={{ fontWeight: 700 }}>
                Docs & FAQ
              </Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
              <strong>Which models are supported?</strong> Qwen chat and embedding models, served
              OpenAI-compatible. See the full list and prices in the pricing section above.
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
              <strong>How is usage billed?</strong> Per token at each model’s current rate, drawn from your
              prepaid balance. Requests stop when the balance reaches zero.
            </Typography>
            <Typography variant="body2" color="text.secondary">
              <strong>How do I pay?</strong> Bank transfer or pay order in PKR. Upload proof and TMC verifies
              it, usually within 24 hours.
            </Typography>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <Typography variant="h5" sx={{ fontWeight: 700, mb: 1.5 }}>
              Large or custom needs?
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              For volume pricing, dedicated capacity or a bespoke deployment, get in touch with your TMC
              account team and we’ll scope it with you.
            </Typography>
            <Button component={RouterLink} to="/signup" variant="contained">
              Create an account
            </Button>
          </Grid>
        </Grid>
      </Container>
    </Box>
  );
}

function Footer() {
  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Divider sx={{ mb: 3 }} />
      <Stack direction={{ xs: "column", sm: "row" }} sx={{ alignItems: "center", justifyContent: "space-between", gap: 2 }}>
        <TmcLogo height={22} />
        <Typography variant="caption" color="text.secondary">
          TAP — the TMC Agent Platform. Sovereign cloud, billed in PKR.
        </Typography>
        <Stack direction="row" sx={{ gap: 2 }}>
          <Link component={RouterLink} to="/login" underline="hover" variant="body2">
            Log in
          </Link>
          <Link component={RouterLink} to="/signup" underline="hover" variant="body2">
            Get started
          </Link>
        </Stack>
      </Stack>
    </Container>
  );
}

export function Landing() {
  return (
    <Box sx={{ bgcolor: brand.canvas, minHeight: "100vh" }}>
      <Header />
      <Hero />
      <Products />
      <Pricing />
      <HowPayment />
      <DocsFaq />
      <Footer />
    </Box>
  );
}
