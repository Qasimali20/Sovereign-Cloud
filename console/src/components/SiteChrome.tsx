// Shared chrome for the public marketing pages (landing, pricing): a dark sticky header and a footer,
// both matching the TAP website. Contact details and the docs link are placeholders pending Brand/Product
// (handover open items).

import { Box, Button, Container, Link, Stack, Typography } from "@mui/material";
import { Link as RouterLink } from "react-router-dom";

const INK = "#242424";

export function SiteHeader() {
  return (
    <Box
      component="header"
      sx={{
        position: "sticky",
        top: 0,
        zIndex: 20,
        backgroundColor: "rgba(36,36,36,0.94)",
        borderBottom: "1px solid rgba(255,255,255,0.12)",
        backdropFilter: "blur(14px)",
      }}
    >
      <Container maxWidth="lg">
        <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", py: 1.5, gap: 2 }}>
          <Link component={RouterLink} to="/" aria-label="TAP home" sx={{ display: "inline-flex" }}>
            <Box component="img" src="/tap-logo-white.svg" alt="TAP, TMC Agent Platform" sx={{ height: 26, display: "block" }} />
          </Link>
          <Stack direction="row" sx={{ alignItems: "center", gap: { xs: 0.5, sm: 1 } }}>
            <Button component={RouterLink} to="/" sx={{ color: "#fff", display: { xs: "none", md: "inline-flex" } }}>
              Product
            </Button>
            <Button component={RouterLink} to="/pricing" sx={{ color: "#fff", display: { xs: "none", sm: "inline-flex" } }}>
              Pricing
            </Button>
            <Button component={RouterLink} to="/login" sx={{ color: "#fff" }}>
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

export function SiteFooter() {
  return (
    <Box component="footer" sx={{ bgcolor: INK, color: "#fff", mt: 8 }}>
      <Container maxWidth="lg" sx={{ py: 5 }}>
        <Stack direction={{ xs: "column", sm: "row" }} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", gap: 2 }}>
          <Box component="img" src="/tap-logo-white.svg" alt="TAP, TMC Agent Platform" sx={{ height: 24 }} />
          <Typography variant="body2" sx={{ color: "#B3B2B3" }}>
            Sovereign AI infrastructure, hosted in Pakistan.
          </Typography>
          <Stack direction="row" sx={{ gap: 3 }}>
            <Link component={RouterLink} to="/pricing" underline="hover" variant="body2" sx={{ color: "#fff" }}>
              Pricing
            </Link>
            <Link component={RouterLink} to="/login" underline="hover" variant="body2" sx={{ color: "#fff" }}>
              Log in
            </Link>
            <Link component={RouterLink} to="/signup" underline="hover" variant="body2" sx={{ color: "#fff" }}>
              Get started
            </Link>
          </Stack>
        </Stack>
      </Container>
    </Box>
  );
}
