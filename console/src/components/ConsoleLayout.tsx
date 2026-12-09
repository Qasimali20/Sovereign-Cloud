import AccountBalanceWalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined";
import AppsOutlined from "@mui/icons-material/AppsOutlined";
import ApartmentOutlined from "@mui/icons-material/ApartmentOutlined";
import ArrowDropDown from "@mui/icons-material/ArrowDropDown";
import FolderOutlined from "@mui/icons-material/FolderOutlined";
import GroupsOutlined from "@mui/icons-material/GroupsOutlined";
import HelpOutlineOutlined from "@mui/icons-material/HelpOutlineOutlined";
import HomeOutlined from "@mui/icons-material/HomeOutlined";
import ListAltOutlined from "@mui/icons-material/ListAltOutlined";
import PaymentsOutlined from "@mui/icons-material/PaymentsOutlined";
import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined";
import TuneOutlined from "@mui/icons-material/TuneOutlined";
import Search from "@mui/icons-material/Search";
import DarkModeOutlined from "@mui/icons-material/DarkModeOutlined";
import LightModeOutlined from "@mui/icons-material/LightModeOutlined";
import SettingsBrightnessOutlined from "@mui/icons-material/SettingsBrightnessOutlined";
import type { SvgIconComponent } from "@mui/icons-material";
import {
  Alert,
  AppBar,
  Autocomplete,
  Avatar,
  Box,
  Button,
  Divider,
  Drawer,
  IconButton,
  InputAdornment,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Chip,
  ListSubheader,
  Menu,
  MenuItem,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Toolbar,
  Tooltip,
  Typography,
} from "@mui/material";
import { useColorScheme } from "@mui/material/styles";
import MenuOutlined from "@mui/icons-material/MenuOutlined";
import { useEffect, useMemo, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";

import { usePaymentsQueue } from "../api/adminBilling";
import { useBillingSummary } from "../api/billing";
import { signOut } from "../api/client";
import { useMe, useResources } from "../api/hooks";
import { useAccessRequestQueue } from "../api/security";
import { KINDS } from "../kinds";
import { useProject } from "../project";
import { ALL_SERVICES, PINNED, TIERS } from "../services";
import { brand } from "../theme";
import { NotificationsBell } from "./NotificationsBell";
import { ThemeToggle } from "./ThemeToggle";
import { ChangePasswordDialog } from "./Password";
import { BrandedLoader } from "./BrandedLoader";

const DRAWER = 256;

function NavItem({ label, icon: Icon, to, count = 0 }: { label: string; icon: SvgIconComponent; to: string; count?: number }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const selected = to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(`${to}/`);
  return (
    <ListItemButton
      selected={selected}
      onClick={() => navigate(to)}
      sx={{
        mx: 1,
        borderRadius: 5,
        py: 0.5,
        minHeight: 34,
        "&.Mui-selected": { bgcolor: brand.greenSoft, "&:hover": { bgcolor: brand.greenSoft } },
      }}
    >
      <ListItemIcon sx={{ minWidth: 32, color: brand.ink }}>
        <Icon sx={{ fontSize: 19 }} />
      </ListItemIcon>
      <ListItemText primary={label} slotProps={{ primary: { noWrap: true, sx: { fontSize: 13.5 } } }} />
      {count > 0 && (
        <Chip size="small" color="primary" label={count} aria-label={`${count} open`}
          sx={{ height: 18, fontSize: 11, fontWeight: 700, "& .MuiChip-label": { px: 0.75 } }} />
      )}
    </ListItemButton>
  );
}

/** Customers entry for platform operators, with the number of open access requests (one query, shared cache). */
function CustomersNavItem() {
  const { data } = useAccessRequestQueue();
  const open = data?.filter((r) => r.status === "open").length ?? 0;
  return <NavItem label="Customers" icon={ApartmentOutlined} to="/customers" count={open} />;
}

/** Payment-verification queue for TMC staff, badged with how many orders are waiting. */
function PaymentsNavItem() {
  const { data } = usePaymentsQueue();
  return <NavItem label="Payments" icon={PaymentsOutlined} to="/payments" count={data?.length ?? 0} />;
}

function Section({ title }: { title: string }) {
  return (
    <ListSubheader
      disableSticky
      sx={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", lineHeight: "30px", color: brand.inkSoft, mt: 1 }}
    >
      {title.toUpperCase()}
    </ListSubheader>
  );
}

function Navigation() {
  const { data: me } = useMe();
  return (
    <Box component="nav" aria-label="Primary" sx={{ overflowY: "auto", pb: 3 }}>
      <List dense disablePadding sx={{ pt: 1 }}>
        <NavItem label="Home" icon={HomeOutlined} to="/" />
        <NavItem label="All products" icon={AppsOutlined} to="/products" />
        <NavItem label="Account & credit" icon={AccountBalanceWalletOutlined} to="/account" />
        <NavItem label="Billing" icon={ReceiptLongOutlined} to="/billing" />
        {me?.role === "admin" && <NavItem label="Organisation" icon={GroupsOutlined} to="/organisation" />}
        {me?.is_payment_reviewer && <PaymentsNavItem />}
        {me?.is_platform_admin && <NavItem label="Orders" icon={ListAltOutlined} to="/orders" />}
        {me?.is_platform_admin && <NavItem label="Billing settings" icon={TuneOutlined} to="/billing-settings" />}
        {me?.is_platform_admin && <CustomersNavItem />}
      </List>
      <Divider sx={{ mt: 1 }} />
      <List dense disablePadding>
        <Section title="Pinned" />
        {PINNED.map((s) => (
          <NavItem key={`pin-${s.slug}`} label={s.name} icon={s.icon} to={s.route} />
        ))}
        {TIERS.map((tier) => (
          <Box key={tier.id}>
            <Section title={tier.name} />
            {tier.services.map((s) => (
              <NavItem key={s.slug} label={s.name} icon={s.icon} to={s.route} />
            ))}
          </Box>
        ))}
      </List>
    </Box>
  );
}

/** The customer's permanent Customer ID (TMC-C-000123), shown in the header per the spec. Operators and
 * not-yet-activated accounts have none, so nothing is shown. */
function CustomerIdChip() {
  const { data } = useBillingSummary();
  if (!data?.customer_id) return null;
  return (
    <Tooltip title="Your Customer ID — on every order, invoice and receipt">
      <Chip
        size="small"
        label={data.customer_id}
        variant="outlined"
        sx={{ ml: 1.5, fontWeight: 600, borderColor: brand.line, color: brand.inkSoft }}
      />
    </Tooltip>
  );
}

interface Banner {
  severity: "error" | "warning" | "info";
  message: string;
  actionLabel: string;
  to: string;
}

const DAY_MS = 86_400_000;

/** The single most-urgent account prompt, chosen from the billing summary. Only one banner shows at a time,
 * in descending urgency: balance run out, payment under review, balance low, trial ending, not activated.
 * Balance prompts apply only to activated customers (a registered account has no balance or trial yet). */
function pickBanner(data: ReturnType<typeof useBillingSummary>["data"]): Banner | null {
  // Only real customers (a Customer ID is assigned at signup); never platform operators.
  if (!data?.customer_id) return null;
  const activated = data.activation_status === "activated";

  if (activated && data.alert_level === "empty") {
    return {
      severity: "error",
      message: "Your balance has run out. Metered services are paused until you add credit.",
      actionLabel: "Add credit",
      to: "/account",
    };
  }
  if (activated && data.orders_under_review > 0) {
    return {
      severity: "info",
      message:
        data.orders_under_review === 1
          ? "Your payment is under review. Your balance updates once it is approved."
          : `${data.orders_under_review} of your payments are under review. Balances update once approved.`,
      actionLabel: "View orders",
      to: "/billing",
    };
  }
  if (activated && (data.alert_level === "low" || data.alert_level === "critical")) {
    return {
      severity: "warning",
      message:
        data.alert_level === "critical"
          ? "Your balance is very low. Top up now to keep your services running."
          : "Your balance is running low. Add credit to avoid any interruption.",
      actionLabel: "Add credit",
      to: "/account",
    };
  }
  if (activated && data.trial_expires_at) {
    const days = Math.ceil((data.trial_expires_at * 1000 - Date.now()) / DAY_MS);
    if (days >= 0 && days <= 3) {
      return {
        severity: "warning",
        message:
          days <= 0
            ? "Your free trial ends today. Add credit to keep your services running."
            : `Your free trial ends in ${days} day${days === 1 ? "" : "s"}. Add credit to keep going.`,
        actionLabel: "Add credit",
        to: "/account",
      };
    }
  }
  if (!activated) {
    return {
      severity: "info",
      message:
        "Activate your account to buy services. Products, docs and pricing are available now; purchasing unlocks after activation.",
      actionLabel: "Activate account",
      to: "/account",
    };
  }
  return null;
}

function StatusBanner() {
  const navigate = useNavigate();
  const { data } = useBillingSummary();
  const banner = pickBanner(data);
  if (!banner) return null;
  return (
    <Alert
      severity={banner.severity}
      sx={{ mb: 2 }}
      action={
        <Button color="inherit" size="small" onClick={() => navigate(banner.to)}>
          {banner.actionLabel}
        </Button>
      }
    >
      {banner.message}
    </Alert>
  );
}

function ProjectPicker() {
  const { project, projects, select } = useProject();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <Button
        variant="outlined"
        size="small"
        color="secondary"
        startIcon={<FolderOutlined sx={{ fontSize: 18 }} />}
        endIcon={<ArrowDropDown />}
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={{ borderColor: brand.line, color: brand.ink, fontWeight: 500, ml: 2 }}
      >
        {project?.name ?? "No project"}
      </Button>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        {projects.map((p) => (
          <MenuItem
            key={p.id}
            selected={p.id === project?.id}
            onClick={() => {
              select(p.id);
              setAnchor(null);
            }}
          >
            {p.name}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

interface SearchOption {
  label: string;
  group: string;
  to: string;
}

function GlobalSearch() {
  const navigate = useNavigate();
  const { project } = useProject();
  const pid = project?.id ?? "";
  const vms = useResources(pid, "vm").data ?? [];
  const dbs = useResources(pid, "database").data ?? [];
  const vdbs = useResources(pid, "vectordb").data ?? [];
  const llms = useResources(pid, "llm").data ?? [];
  const options = useMemo<SearchOption[]>(
    () => [
      ...[...vms, ...dbs, ...vdbs, ...llms].map((r) => ({
        label: r.name,
        group: KINDS[r.kind].title,
        to: `/${KINDS[r.kind].path}/${r.id}`,
      })),
      ...ALL_SERVICES.map((s) => ({ label: s.name, group: "Products", to: s.route })),
    ],
    [vms, dbs, vdbs, llms],
  );
  return (
    <Autocomplete
      size="small"
      options={options}
      groupBy={(o) => o.group}
      getOptionLabel={(o) => o.label}
      onChange={(_, value) => value && navigate(value.to)}
      blurOnSelect
      clearOnBlur
      sx={{ width: { xs: 200, md: 340 } }}
      renderInput={(params) => (
        <TextField
          {...params}
          placeholder="Search products and resources"
          slotProps={{
            ...params.slotProps,
            input: {
              ...params.slotProps.input,
              startAdornment: (
                <InputAdornment position="start">
                  <Search fontSize="small" />
                </InputAdornment>
              ),
              sx: { borderRadius: 5, bgcolor: brand.muted, fontSize: 13.5, "& fieldset": { border: "none" } },
            },
          }}
        />
      )}
    />
  );
}

const THEMES = [
  { mode: "light", label: "Light", icon: LightModeOutlined },
  { mode: "dark", label: "Dark", icon: DarkModeOutlined },
  { mode: "system", label: "System", icon: SettingsBrightnessOutlined },
] as const;

/** Light, Dark or System (follows the device, live). MUI stores the choice per browser. */
function ThemeChoice() {
  const { mode, setMode } = useColorScheme();
  return (
    <Box sx={{ px: 2, py: 1 }}>
      <Typography variant="caption" color="text.secondary">
        Theme
      </Typography>
      <ToggleButtonGroup
        exclusive
        size="small"
        fullWidth
        value={mode ?? "system"}
        onChange={(_, value: (typeof THEMES)[number]["mode"] | null) => value && setMode(value)}
        aria-label="Theme"
        sx={{ mt: 0.5 }}
      >
        {THEMES.map(({ mode: value, label, icon: Icon }) => (
          <ToggleButton key={value} value={value} aria-label={label} sx={{ gap: 0.5, py: 0.5, fontSize: 12.5 }}>
            <Icon sx={{ fontSize: 16 }} />
            {label}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </Box>
  );
}

function UserMenu() {
  const { data: me } = useMe();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [changing, setChanging] = useState(false);
  return (
    <>
      <ChangePasswordDialog open={changing} onClose={() => setChanging(false)} />
      <IconButton onClick={(e) => setAnchor(e.currentTarget)} aria-label="Account" sx={{ ml: 0.5 }}>
        <Avatar sx={{ width: 30, height: 30, bgcolor: brand.avatar, color: "#fff", fontSize: 14 }}>
          {me?.name.charAt(0).toUpperCase() ?? "?"}
        </Avatar>
      </IconButton>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        <Box sx={{ px: 2, py: 1, minWidth: 220 }}>
          <Typography sx={{ fontWeight: 600, fontSize: 14 }}>{me?.name}</Typography>
          <Typography variant="body2" color="text.secondary">
            {me?.email}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {me?.organization.name} · {me?.role}
          </Typography>
        </Box>
        <Divider />
        <MenuItem
          onClick={() => {
            setAnchor(null);
            setChanging(true);
          }}
        >
          Change password
        </MenuItem>
        <Divider />
        <ThemeChoice />
        <Divider />
        <MenuItem onClick={signOut}>Sign out</MenuItem>
      </Menu>
    </>
  );
}

export function ConsoleLayout() {
  const { project } = useProject();
  const { pathname } = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  // Close the slide-in drawer whenever navigation happens (nav item, search, banner action).
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);
  return (
    <Box sx={{ display: "flex", minHeight: "100vh" }}>
      {/* Skip link (WCAG 2.4.1): hidden until focused, lets keyboard users jump past the nav to the page. */}
      <Box
        component="a"
        href="#main-content"
        sx={{
          position: "absolute",
          left: 8,
          top: -40,
          zIndex: (t) => t.zIndex.drawer + 2,
          px: 2,
          py: 1,
          borderRadius: 1,
          bgcolor: brand.hero,
          color: brand.heroText,
          "&:focus": { top: 8 },
        }}
      >
        Skip to content
      </Box>
      <AppBar position="fixed" color="inherit" sx={{ zIndex: (t) => t.zIndex.drawer + 1, borderBottom: `1px solid ${brand.line}` }}>
        <Toolbar variant="dense" sx={{ minHeight: 56, gap: 1 }}>
          <IconButton
            edge="start"
            onClick={() => setMobileOpen((o) => !o)}
            aria-label="Open navigation menu"
            sx={{ display: { xs: "inline-flex", md: "none" }, mr: 0.5 }}
          >
            <MenuOutlined />
          </IconButton>
          <Typography
            component="span"
            aria-label="TAP"
            sx={{ fontWeight: 800, fontSize: 20, letterSpacing: "0.04em", color: brand.ink }}
          >
            TAP
          </Typography>
          <Box sx={{ display: { xs: "none", md: "flex" }, alignItems: "center" }}>
            <CustomerIdChip />
            <ProjectPicker />
          </Box>
          <Box sx={{ flex: 1 }} />
          <Box sx={{ display: { xs: "none", sm: "block" } }}>
            <GlobalSearch />
          </Box>
          <Tooltip title="Help">
            <IconButton
              href="/v1/docs"
              target="_blank"
              rel="noreferrer"
              aria-label="API reference"
              sx={{ display: { xs: "none", sm: "inline-flex" } }}
            >
              <HelpOutlineOutlined fontSize="small" />
            </IconButton>
          </Tooltip>
          <ThemeToggle />
          <NotificationsBell />
          <UserMenu />
        </Toolbar>
      </AppBar>
      <Box component="nav" sx={{ width: { md: DRAWER }, flexShrink: { md: 0 } }} aria-label="Primary navigation">
        {/* Phones & small tablets: slide-in drawer toggled by the hamburger. */}
        <Drawer
          variant="temporary"
          open={mobileOpen}
          onClose={() => setMobileOpen(false)}
          ModalProps={{ keepMounted: true }}
          sx={{
            display: { xs: "block", md: "none" },
            "& .MuiDrawer-paper": { width: DRAWER, boxSizing: "border-box" },
          }}
        >
          <Toolbar variant="dense" sx={{ minHeight: 56 }} />
          <Navigation />
        </Drawer>
        {/* Desktop: the fixed sidebar. */}
        <Drawer
          variant="permanent"
          open
          sx={{
            display: { xs: "none", md: "block" },
            "& .MuiDrawer-paper": { width: DRAWER, boxSizing: "border-box", borderRight: `1px solid ${brand.line}` },
          }}
        >
          <Toolbar variant="dense" sx={{ minHeight: 56 }} />
          <Navigation />
        </Drawer>
      </Box>
      <Box component="main" id="main-content" sx={{ flex: 1, minWidth: 0, px: { xs: 2, md: 4 }, pt: 10, pb: 6 }}>
        <Box sx={{ maxWidth: 1180, mx: "auto" }}>
          <StatusBanner />
          {project ? <Outlet /> : <BrandedLoader variant="fullscreen" message="Loading your console…" />}
        </Box>
      </Box>
    </Box>
  );
}
