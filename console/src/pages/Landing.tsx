// Public marketing landing page (/). Full build to the TAP website handover: hero, Why TAP comparison,
// product + a self-contained Playground demo, three steps, security accordion with a request-travel diagram,
// roadmap, pricing teaser, FAQ and closing CTA. Scroll-reveal animation is progressive enhancement.
// Final hero/data-location wording and the security certifications list are pending the deferred decisions.

import ApiOutlined from "@mui/icons-material/ApiOutlined";
import BoltOutlined from "@mui/icons-material/BoltOutlined";
import CheckCircleOutlined from "@mui/icons-material/CheckCircleOutlined";
import DnsOutlined from "@mui/icons-material/DnsOutlined";
import ExpandMoreOutlined from "@mui/icons-material/ExpandMoreOutlined";
import PsychologyOutlined from "@mui/icons-material/PsychologyOutlined";
import ShieldOutlined from "@mui/icons-material/ShieldOutlined";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Container,
  GlobalStyles,
  Grid,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
  useMediaQuery,
} from "@mui/material";
import type { SvgIconComponent } from "@mui/icons-material";
import { useEffect, useState, type ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";

import { SiteFooter, SiteHeader } from "../components/SiteChrome";
import { rupeesWhole } from "../format";
import { PACKAGES } from "../pricing";

const INK = "#242424";
const GREEN = "#8AC441";

/** Scroll-reveal styles: sections rise into view where supported; shown immediately otherwise. */
const revealStyles = (
  <GlobalStyles
    styles={{
      "@supports (animation-timeline: view())": {
        ".rv": { animation: "landing-rv linear both", animationTimeline: "view()", animationRange: "entry 0% entry 55%" },
        "@keyframes landing-rv": { from: { opacity: 0, transform: "translateY(26px)" }, to: { opacity: 1, transform: "none" } },
      },
      "@media (prefers-reduced-motion: reduce)": { ".rv": { animation: "none !important" } },
    }}
  />
);

function Reveal({ children, sx }: { children: ReactNode; sx?: object }) {
  return (
    <Box className="rv" sx={sx}>
      {children}
    </Box>
  );
}

function SectionHeading({ overline, title, lead }: { overline?: string; title: string; lead?: string }) {
  return (
    <Box sx={{ mb: 4, maxWidth: 680 }}>
      {overline && (
        <Typography variant="overline" sx={{ color: "primary.dark" }}>
          {overline}
        </Typography>
      )}
      <Typography variant="h2">{title}</Typography>
      {lead && (
        <Typography color="text.secondary" sx={{ mt: 1.5, fontSize: 18 }}>
          {lead}
        </Typography>
      )}
    </Box>
  );
}

/* ----------------------------------- Hero ----------------------------------- */

function Hero() {
  return (
    <Box
      sx={{
        position: "relative",
        overflow: "hidden",
        bgcolor: INK,
        color: "#fff",
        backgroundImage: "linear-gradient(180deg,rgba(36,36,36,0.97) 0%,rgba(36,36,36,0.92) 55%,rgba(36,36,36,0.78) 100%), url(/hall-panel.jpg)",
        backgroundSize: "cover",
        backgroundPosition: "center 70%",
      }}
    >
      <Container maxWidth="lg" sx={{ py: { xs: 9, md: 14 } }}>
        <Chip label="Qwen model APIs & private infrastructure" size="small" sx={{ bgcolor: "rgba(255,255,255,0.12)", color: "#E6E7E8", mb: 3 }} />
        <Typography
          component="h1"
          sx={{ fontFamily: (t) => t.typography.h1.fontFamily, fontSize: { xs: 42, md: 72 }, fontWeight: 800, lineHeight: 1.02, letterSpacing: "-0.035em", maxWidth: 940, textWrap: "balance" }}
        >
          Sovereign AI, under your control.
        </Typography>
        <Typography sx={{ mt: 3, fontSize: { xs: 17, md: 20 }, lineHeight: 1.6, color: "#E6E7E8", maxWidth: 640 }}>
          OpenAI-compatible Qwen endpoints and private infrastructure, hosted in Pakistan and billed in
          rupees, with transparent per-token pricing and local invoicing.
        </Typography>
        <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: 1.5, mt: 4.5 }}>
          <Button component={RouterLink} to="/signup" variant="contained" size="large">
            Get started
          </Button>
          <Button
            component={RouterLink}
            to="/pricing"
            size="large"
            variant="outlined"
            sx={{ color: "#fff", borderColor: "rgba(255,255,255,0.7)", "&:hover": { borderColor: "#fff", bgcolor: "rgba(255,255,255,0.08)" } }}
          >
            See pricing
          </Button>
        </Stack>
        <Typography variant="body2" sx={{ mt: 3, color: "#B3B2B3" }}>
          Prepaid, with free trial credit on activation. Paid top-ups go live once TMC verifies your payment,
          usually within 24 hours.
        </Typography>
      </Container>
    </Box>
  );
}

/* --------------------------------- Why TAP ---------------------------------- */

const COMPARISON: { label: string; mainstream: string; tap: string }[] = [
  { label: "Where it runs", mainstream: "Global regions, offshore", tap: "Private infrastructure, hosted in Pakistan" },
  { label: "Model access", mainstream: "Shared public endpoints", tap: "Private, OpenAI-compatible endpoints" },
  { label: "Billing", mainstream: "USD, card, foreign invoicing", tap: "PKR, prepaid, local invoicing" },
  { label: "Spend control", mainstream: "Post-paid, surprise bills", tap: "Prepaid balance, stops at zero" },
  { label: "Support", mainstream: "Global support tiers", tap: "A local TMC team" },
];

function WhyTap() {
  return (
    <Container maxWidth="lg" sx={{ py: { xs: 7, md: 10 } }}>
      <Reveal>
        <SectionHeading overline="Why TAP" title="Built for data that can't leave the country" lead="The reach of a cloud AI platform, on infrastructure you can point to." />
        {/* Table on desktop */}
        <Card sx={{ display: { xs: "none", md: "block" } }}>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell />
                <TableCell>Mainstream cloud AI</TableCell>
                <TableCell sx={{ color: "primary.dark", fontWeight: 700 }}>TAP</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {COMPARISON.map((r) => (
                <TableRow key={r.label}>
                  <TableCell sx={{ fontWeight: 600 }}>{r.label}</TableCell>
                  <TableCell color="text.secondary">{r.mainstream}</TableCell>
                  <TableCell sx={{ fontWeight: 600 }}>{r.tap}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
        {/* Stacked cards on mobile */}
        <Stack sx={{ display: { xs: "flex", md: "none" }, gap: 1.5 }}>
          {COMPARISON.map((r) => (
            <Card key={r.label}>
              <CardContent sx={{ p: 2.5 }}>
                <Typography sx={{ fontWeight: 700, mb: 1 }}>{r.label}</Typography>
                <Typography variant="body2" color="text.secondary">
                  Mainstream cloud AI: {r.mainstream}
                </Typography>
                <Typography variant="body2" sx={{ fontWeight: 600, mt: 0.5 }}>
                  TAP: {r.tap}
                </Typography>
              </CardContent>
            </Card>
          ))}
        </Stack>
      </Reveal>
    </Container>
  );
}

/* ---------------------------- Product + Playground --------------------------- */

const MODELS = [
  { name: "Qwen3.6 35B", kind: "Chat", context: "32,768-token context", rate: "Input from Rs 55 / 1M tokens" },
  { name: "Qwen3 Embedding 4B", kind: "Embedding", context: "8,192-token context", rate: "Rs 8 / 1M tokens" },
];

const DEMO_ANSWER = "Net 30 invoice for Rs 482,000 to Orient Textiles, due 14 Aug. Two line items, 16% tax applied.";

function PlaygroundDemo() {
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [shown, setShown] = useState(reduced ? DEMO_ANSWER.length : 0);

  useEffect(() => {
    if (reduced) {
      setShown(DEMO_ANSWER.length);
      return;
    }
    setShown(0);
    let i = 0;
    const id = window.setInterval(() => {
      i += 1;
      setShown(i);
      if (i >= DEMO_ANSWER.length) window.clearInterval(id);
    }, 22);
    return () => window.clearInterval(id);
  }, [reduced]);

  const progress = shown / DEMO_ANSWER.length;
  const tokens = Math.round(2000 + 500 * progress); // 2,000 input + up to 500 output
  const cost = 0.195 * progress; // Rs 0.195 at completion

  return (
    <Card sx={{ bgcolor: INK, color: "#fff", border: "none", height: "100%" }}>
      <CardContent sx={{ p: 3 }}>
        <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", mb: 2 }}>
          <Typography variant="overline" sx={{ color: GREEN }}>
            Playground · example
          </Typography>
          <Typography variant="mono" sx={{ color: "#B3B2B3" }}>
            {tokens.toLocaleString("en-PK")} tokens · Rs {cost.toFixed(4)}
          </Typography>
        </Stack>
        <Typography variant="mono" sx={{ display: "block", color: "#B3B2B3", mb: 1 }}>
          &gt; Summarise this invoice in one line.
        </Typography>
        <Typography variant="mono" sx={{ display: "block", color: "#fff", minHeight: 72, lineHeight: 1.6 }}>
          {DEMO_ANSWER.slice(0, shown)}
          {shown < DEMO_ANSWER.length && <Box component="span" sx={{ opacity: 0.6 }}>▋</Box>}
        </Typography>
        <Typography variant="caption" sx={{ color: "#8C8C8C", mt: 2, display: "block" }}>
          Illustration only. Figures assume Qwen3.6 35B at Rs 55 / Rs 170 per million tokens.
        </Typography>
      </CardContent>
    </Card>
  );
}

function ProductCard({ icon: Icon, name, tagline, body }: { icon: SvgIconComponent; name: string; tagline: string; body: string }) {
  return (
    <Card sx={{ height: "100%" }}>
      <CardContent sx={{ p: 3 }}>
        <Box sx={{ color: "primary.dark", mb: 1.5 }}>
          <Icon fontSize="large" />
        </Box>
        <Typography variant="h4">{name}</Typography>
        <Typography variant="body2" sx={{ color: "primary.dark", fontWeight: 600, mb: 1 }}>
          {tagline}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {body}
        </Typography>
      </CardContent>
    </Card>
  );
}

function Product() {
  return (
    <Box id="products" sx={{ bgcolor: "#F6F6F7", borderTop: "1px solid", borderBottom: "1px solid", borderColor: "divider" }}>
      <Container maxWidth="lg" sx={{ py: { xs: 7, md: 10 } }}>
        <Reveal>
          <SectionHeading overline="Product" title="Private LLM inference, live today" lead="Call private Qwen endpoints with the OpenAI SDKs you already use. Pay only for the tokens you consume." />
          <Grid container spacing={3} sx={{ alignItems: "stretch" }}>
            <Grid size={{ xs: 12, md: 6 }}>
              <Stack sx={{ gap: 2 }}>
                {MODELS.map((m) => (
                  <Card key={m.name}>
                    <CardContent sx={{ p: 2.5 }}>
                      <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
                        <Typography variant="h4">{m.name}</Typography>
                        <Chip size="small" label={m.kind} color={m.kind === "Chat" ? "success" : "default"} />
                      </Stack>
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                        {m.context} · {m.rate}
                      </Typography>
                    </CardContent>
                  </Card>
                ))}
                <Stack sx={{ gap: 1, mt: 1 }}>
                  {["OpenAI-compatible: change base_url and key, nothing else", "Billed per token from your prepaid balance", "Private endpoints on sovereign hardware"].map((t) => (
                    <Stack key={t} direction="row" sx={{ gap: 1, alignItems: "flex-start" }}>
                      <CheckCircleOutlined sx={{ fontSize: 18, color: "primary.dark", mt: 0.25 }} />
                      <Typography variant="body2">{t}</Typography>
                    </Stack>
                  ))}
                </Stack>
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <PlaygroundDemo />
            </Grid>
          </Grid>

          <Grid container spacing={2.5} sx={{ mt: 1 }}>
            <Grid size={{ xs: 12, md: 4 }}>
              <ProductCard icon={PsychologyOutlined} name="Qwen model APIs" tagline="OpenAI-compatible, billed per token" body="Private chat and embedding endpoints over a sovereign catalogue." />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <ProductCard icon={DnsOutlined} name="Virtual machines" tagline="Ubuntu on KubeVirt" body="Ubuntu VMs reachable over SSH within seconds, metered by the hour." />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <ProductCard icon={BoltOutlined} name="GPU & storage" tagline="Coming soon" body="Dedicated GPU instances and persistent storage on the same substrate." />
            </Grid>
          </Grid>
        </Reveal>
      </Container>
    </Box>
  );
}

/* -------------------------------- Three steps -------------------------------- */

const STEPS = [
  { title: "Sign up and activate", body: "Create your account and activate it. Activation adds free trial credit so you can start testing." },
  { title: "Top up in rupees", body: "Pick a package or build a custom top-up, then pay by bank transfer or pay order. TMC verifies payments, usually within 24 hours." },
  { title: "Deploy and call", body: "Launch a private endpoint and point your existing OpenAI-compatible code at it." },
];

function Steps() {
  return (
    <Container maxWidth="lg" id="how" sx={{ py: { xs: 7, md: 10 } }}>
      <Reveal>
        <SectionHeading overline="How it works" title="From sign-up to your first call" />
        <Grid container spacing={3}>
          {STEPS.map((s, i) => (
            <Grid size={{ xs: 12, md: 4 }} key={s.title}>
              <Stack direction="row" sx={{ gap: 2, alignItems: "flex-start" }}>
                <Box sx={{ flexShrink: 0, width: 36, height: 36, borderRadius: "50%", bgcolor: "rgba(138,196,65,0.18)", color: "primary.dark", fontWeight: 700, display: "grid", placeItems: "center" }}>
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
      </Reveal>
    </Container>
  );
}

/* ---------------------- Security & governance + diagram ---------------------- */

const TRAVEL = ["Your app", "Private endpoint", "Sovereign model", "Your audit log"];

const SECURITY = [
  { stage: 1, title: "Private endpoints", body: "Your traffic reaches a private, OpenAI-compatible endpoint, not a shared public API." },
  { stage: 2, title: "In-country routing", body: "Requests travel over infrastructure hosted in Pakistan." },
  { stage: 3, title: "Isolated inference", body: "Models run on dedicated, sovereign hardware." },
  { stage: 4, title: "Auditable by default", body: "Every request is written to your own audit trail." },
  { stage: 0, title: "Access you control", body: "Roles, projects and API keys scope who can do what." },
  { stage: 0, title: "Spend you govern", body: "A prepaid balance draws down as you go and stops at zero." },
];

function RequestDiagram({ active }: { active: number }) {
  return (
    <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1, alignItems: "center", mb: 3 }}>
      {TRAVEL.map((node, i) => (
        <Stack key={node} direction="row" sx={{ alignItems: "center", gap: 1 }}>
          <Box
            sx={{
              px: 1.5,
              py: 1,
              borderRadius: 2,
              fontSize: 13,
              fontWeight: 600,
              border: "1px solid",
              borderColor: active === i + 1 ? "primary.main" : "divider",
              bgcolor: active === i + 1 ? "rgba(138,196,65,0.14)" : "background.paper",
              transition: "all .2s ease",
            }}
          >
            <Box component="span" sx={{ color: "primary.dark", mr: 0.75, fontWeight: 700 }}>
              {i + 1}
            </Box>
            {node}
          </Box>
          {i < TRAVEL.length - 1 && <Box sx={{ color: "text.disabled" }}>→</Box>}
        </Stack>
      ))}
    </Stack>
  );
}

function Security() {
  const [active, setActive] = useState(1);
  return (
    <Box id="security" sx={{ bgcolor: "#F6F6F7", borderTop: "1px solid", borderBottom: "1px solid", borderColor: "divider" }}>
      <Container maxWidth="lg" sx={{ py: { xs: 7, md: 10 } }}>
        <Reveal>
          <Stack direction="row" sx={{ alignItems: "center", gap: 1.5, mb: 1 }}>
            <ShieldOutlined sx={{ color: "primary.dark" }} />
            <Typography variant="h2">Security and governance</Typography>
          </Stack>
          <Typography color="text.secondary" sx={{ mb: 3, maxWidth: 680, fontSize: 18 }}>
            How a request travels, and who can see it.
          </Typography>
          <RequestDiagram active={active} />
          <Grid container spacing={4}>
            <Grid size={{ xs: 12, md: 7 }}>
              {SECURITY.map((item, i) => (
                <Accordion
                  key={item.title}
                  disableGutters
                  elevation={0}
                  square
                  defaultExpanded={i === 0}
                  onChange={(_, expanded) => expanded && setActive(item.stage)}
                  sx={{ bgcolor: "transparent", borderBottom: "1px solid", borderColor: "divider", "&:before": { display: "none" } }}
                >
                  <AccordionSummary expandIcon={<ExpandMoreOutlined />}>
                    <Typography sx={{ fontWeight: 600 }}>
                      {item.stage > 0 && <Box component="span" sx={{ color: "primary.dark", mr: 1 }}>{item.stage}</Box>}
                      {item.title}
                    </Typography>
                  </AccordionSummary>
                  <AccordionDetails>
                    <Typography variant="body2" color="text.secondary">
                      {item.body}
                    </Typography>
                  </AccordionDetails>
                </Accordion>
              ))}
            </Grid>
            <Grid size={{ xs: 12, md: 5 }}>
              <Card sx={{ bgcolor: INK, color: "#fff", border: "none" }}>
                <CardContent sx={{ p: 3 }}>
                  <Typography variant="h4" sx={{ color: "#fff", mb: 1 }}>
                    For your organisation
                  </Typography>
                  <Typography variant="body2" sx={{ color: "#B3B2B3" }}>
                    Certifications and audit detail for regulated workloads are being finalised with our
                    security team. Talk to us about your compliance requirements.
                  </Typography>
                  <Button component={RouterLink} to="/signup" variant="contained" sx={{ mt: 2.5 }}>
                    Get started
                  </Button>
                </CardContent>
              </Card>
            </Grid>
          </Grid>
        </Reveal>
      </Container>
    </Box>
  );
}

/* --------------------------------- Roadmap ---------------------------------- */

const ROADMAP = [
  { name: "Private LLM Inference", status: "Live", icon: PsychologyOutlined },
  { name: "Virtual machines", status: "Rolling out", icon: DnsOutlined },
  { name: "Managed databases & vector search", status: "Coming", icon: ApiOutlined },
  { name: "GPU instances & object storage", status: "Coming", icon: BoltOutlined },
];

function Roadmap() {
  return (
    <Container maxWidth="lg" id="roadmap" sx={{ py: { xs: 7, md: 10 } }}>
      <Reveal>
        <SectionHeading overline="Roadmap" title="One platform, rolling out" lead="Private LLM inference is live now. The rest of the sovereign stack follows on the same infrastructure." />
        <Grid container spacing={2.5}>
          {ROADMAP.map((r) => (
            <Grid size={{ xs: 12, sm: 6, md: 3 }} key={r.name}>
              <Card sx={{ height: "100%" }}>
                <CardContent sx={{ p: 2.5 }}>
                  <Box sx={{ color: "primary.dark", mb: 1 }}>
                    <r.icon />
                  </Box>
                  <Typography sx={{ fontWeight: 600, mb: 1 }}>{r.name}</Typography>
                  <Chip size="small" label={r.status} color={r.status === "Live" ? "success" : "default"} />
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      </Reveal>
    </Container>
  );
}

/* ------------------------------ Pricing teaser ------------------------------ */

function PricingTeaser() {
  const cheapest = PACKAGES[0];
  return (
    <Box sx={{ bgcolor: "#F6FAF1", borderTop: "1px solid", borderBottom: "1px solid", borderColor: "divider" }}>
      <Container maxWidth="lg" sx={{ py: { xs: 7, md: 10 } }}>
        <Reveal>
          <Grid container spacing={4} sx={{ alignItems: "center" }}>
            <Grid size={{ xs: 12, md: 7 }}>
              <Typography variant="h2" sx={{ mb: 1 }}>
                Prepaid pricing in rupees
              </Typography>
              <Typography color="text.secondary" sx={{ maxWidth: 560, fontSize: 18 }}>
                Packages from {rupeesWhole(cheapest?.pay ?? 5000)}, with Qwen3.6 35B input from Rs 55 per
                million tokens. All figures include 16% sales tax, and you only draw down a balance you top up.
              </Typography>
            </Grid>
            <Grid size={{ xs: 12, md: 5 }}>
              <Stack direction="row" sx={{ gap: 1.5, justifyContent: { md: "flex-end" } }}>
                <Button component={RouterLink} to="/pricing" variant="contained" size="large">
                  See pricing
                </Button>
                <Button component={RouterLink} to="/signup" variant="outlined" color="secondary" size="large">
                  Get started
                </Button>
              </Stack>
            </Grid>
          </Grid>
        </Reveal>
      </Container>
    </Box>
  );
}

/* ----------------------------------- FAQ ------------------------------------ */

const FAQ = [
  { q: "Which models are supported?", a: "Private Qwen chat and embedding models, served OpenAI-compatible. See the full list and prices on the pricing page." },
  { q: "How is usage billed?", a: "Per token at each model's current rate, drawn from your prepaid balance. Requests stop when the balance reaches zero." },
  { q: "How do I pay?", a: "Bank transfer or pay order in PKR. Upload proof and TMC verifies it, usually within 24 hours." },
  { q: "Can my whole team use one account?", a: "Yes. Invite colleagues to your organisation; they share the same Customer ID, balance and invoices." },
];

function Faq() {
  return (
    <Container maxWidth="md" sx={{ py: { xs: 7, md: 10 } }}>
      <Reveal>
        <SectionHeading overline="FAQ" title="Questions, answered" />
        {FAQ.map((f, i) => (
          <Accordion key={f.q} disableGutters elevation={0} square defaultExpanded={i === 0} sx={{ borderBottom: "1px solid", borderColor: "divider", "&:before": { display: "none" } }}>
            <AccordionSummary expandIcon={<ExpandMoreOutlined />}>
              <Typography sx={{ fontWeight: 600 }}>{f.q}</Typography>
            </AccordionSummary>
            <AccordionDetails>
              <Typography variant="body2" color="text.secondary">
                {f.a}
              </Typography>
            </AccordionDetails>
          </Accordion>
        ))}
      </Reveal>
    </Container>
  );
}

/* ------------------------------- Closing CTA -------------------------------- */

function ClosingCta() {
  return (
    <Box sx={{ bgcolor: INK, color: "#fff" }}>
      <Container maxWidth="lg" sx={{ py: { xs: 9, md: 12 }, textAlign: "center" }}>
        <Typography component="h2" sx={{ fontFamily: (t) => t.typography.h1.fontFamily, fontSize: { xs: 32, md: 48 }, fontWeight: 800, letterSpacing: "-0.025em", mb: 2 }}>
          Build on infrastructure you control.
        </Typography>
        <Typography sx={{ color: "#E6E7E8", maxWidth: 540, mx: "auto", mb: 4, fontSize: 18 }}>
          Start with free trial credit, call a private endpoint in minutes, and keep your spend governed.
        </Typography>
        <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: 1.5, justifyContent: "center" }}>
          <Button component={RouterLink} to="/signup" variant="contained" size="large">
            Get started
          </Button>
          <Button component={RouterLink} to="/pricing" variant="outlined" size="large" sx={{ color: "#fff", borderColor: "rgba(255,255,255,0.7)", "&:hover": { borderColor: "#fff", bgcolor: "rgba(255,255,255,0.08)" } }}>
            See pricing
          </Button>
        </Stack>
      </Container>
    </Box>
  );
}

export function Landing() {
  return (
    <Box sx={{ bgcolor: "background.default", minHeight: "100vh" }}>
      {revealStyles}
      <SiteHeader />
      <Hero />
      <WhyTap />
      <Product />
      <Steps />
      <Security />
      <Roadmap />
      <PricingTeaser />
      <Faq />
      <ClosingCta />
      <SiteFooter />
    </Box>
  );
}
