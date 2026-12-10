/**
 * TAP console theme (MUI v7, React 19)
 * --------------------------------------------------------------
 * Restyles the existing console to the new TAP website look.
 * Same components, same layouts: only colours, type, shape and states change.
 *
 * Usage (the console already uses MUI colour schemes and the "mui-mode" key):
 *
 *   import { ThemeProvider, CssBaseline } from '@mui/material';
 *   import { tapTheme } from './tapTheme';
 *   import './fonts/fonts.css';
 *
 *   <ThemeProvider theme={tapTheme} defaultMode="system">
 *     <CssBaseline />
 *     <App />
 *   </ThemeProvider>
 *
 * Light and dark are both defined under `colorSchemes`, so the existing
 * Light / Dark / System switch keeps working.
 */
import { createTheme, alpha } from '@mui/material/styles';
import type { CSSObject, Theme } from '@mui/material/styles';

/* ---------- Brand values (same as the website) ---------- */
export const tap = {
  ink: '#242424',        // headings, dark surfaces, text on green
  body: '#333333',
  secondary: '#676767',  // supporting text on white
  control: '#8C8C8C',    // input and control borders on white (3.4:1)
  border: '#B3B2B3',     // secondary text on dark surfaces
  divider: '#E6E7E8',
  subtle: '#F6F6F7',
  white: '#FFFFFF',
  green: '#8AC441',      // TMC green: buttons, accents, focus ring
  greenHover: '#9BD152',
  greenDeep: '#68933F',  // icons and graphics on white (not text)
  greenText: '#3F5F1F',  // green text on white or light green (8:1)
  dark: {
    bg: '#1A1A1A',
    paper: '#242424',
    raised: '#2B2B2B',   // menus, dialogs, popovers in dark mode
    text: '#F6F6F7',
    secondary: '#B3B2B3',
    control: 'rgba(255,255,255,0.40)',
    divider: 'rgba(255,255,255,0.12)',
  },
  header: '#242424',     // the console header is dark in both modes, like the website
  fonts: {
    text: '"Red Hat Text", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    display: '"Red Hat Display", "Red Hat Text", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  },
} as const;

/* ---------- Back-compat token layer ----------------------------------------
 * The existing console reads design tokens off a `tap` palette namespace via the
 * `brand` helper (`brand.ink` -> var(--mui-palette-tap-ink)), used in ~190 sx
 * props across 21 files. We keep that contract and remap each token to the new
 * TAP palette, so the whole app adopts the new look without a 190-site rewrite.
 * New code should prefer MUI palette slots, `theme.vars` and `tapSx`. */
export interface TapTokens {
  green: string;
  greenDark: string;
  greenSoft: string;
  greenTint: string;
  avatar: string;
  ink: string;
  inkSoft: string;
  line: string;
  canvas: string;
  surface: string;
  muted: string;
  amber: string;
  sage: string;
  hero: string;
  heroText: string;
  heroMuted: string;
  heroSubtle: string;
  codeBg: string;
  codeText: string;
  okText: string;
  warnText: string;
  warnBg: string;
  errText: string;
  errBg: string;
}

declare module '@mui/material/styles' {
  interface Palette {
    tap: TapTokens;
  }
  interface PaletteOptions {
    tap?: TapTokens;
  }
}

const compatLight: TapTokens = {
  green: tap.green,
  greenDark: tap.greenText, // green used as text: 8:1 on white
  greenSoft: '#EEF6E4', // selected nav, highlighted panels
  greenTint: '#F6FAF1',
  avatar: tap.greenDeep,
  ink: tap.ink,
  inkSoft: tap.secondary,
  line: tap.divider,
  canvas: tap.white,
  surface: tap.white,
  muted: tap.subtle,
  amber: '#B54708',
  sage: '#B9DC8E',
  hero: tap.ink, // dark panels are #242424, like the website
  heroText: tap.white,
  heroMuted: tap.border,
  heroSubtle: '#D0D5DD',
  codeBg: tap.ink,
  codeText: '#E6F2DA',
  okText: tap.greenText,
  warnText: '#B54708',
  warnBg: '#FFFAEB',
  errText: '#B42318',
  errBg: '#FEF3F2',
};

const compatDark: TapTokens = {
  green: tap.green,
  greenDark: tap.green,
  greenSoft: '#1E2C1B',
  greenTint: '#162117',
  avatar: tap.greenDeep,
  ink: tap.dark.text,
  inkSoft: tap.dark.secondary,
  line: tap.dark.divider,
  canvas: tap.dark.bg,
  surface: tap.dark.paper,
  muted: tap.dark.raised,
  amber: '#FDB022',
  sage: '#7FA65A',
  hero: tap.ink,
  heroText: tap.white,
  heroMuted: tap.border,
  heroSubtle: '#D0D5DD',
  codeBg: tap.dark.bg,
  codeText: '#E6F2DA',
  okText: tap.green,
  warnText: '#FDB022',
  warnBg: 'rgba(253,176,34,0.10)',
  errText: '#F97066',
  errBg: 'rgba(249,112,102,0.10)',
};

/** Token references for sx props, e.g. `border: `1px solid ${brand.line}``. They follow the active mode. */
export const brand = Object.fromEntries(
  Object.keys(compatLight).map((key) => [key, `var(--mui-palette-tap-${key})`]),
) as { [K in keyof TapTokens]: string };

/* ---------- Status colours (text, background, border), per mode ---------- */
const status = {
  light: {
    info: { fg: tap.ink, icon: tap.ink, bg: tap.subtle, border: tap.divider },
    success: { fg: tap.ink, icon: tap.greenText, bg: alpha(tap.green, 0.12), border: alpha(tap.green, 0.5) },
    warning: { fg: tap.ink, icon: '#B54708', bg: '#FFFAEB', border: '#FEDF89' },
    error: { fg: tap.ink, icon: '#B42318', bg: '#FEF3F2', border: '#FECDCA' },
    chip: {
      default: { fg: tap.ink, bg: tap.divider, border: tap.divider },
      success: { fg: tap.greenText, bg: alpha(tap.green, 0.18) },
      warning: { fg: '#93370D', bg: '#FEF0C7' },
      error: { fg: '#912018', bg: '#FEE4E2' },
      info: { fg: tap.ink, bg: '#D0D5DD' },
    },
  },
  dark: {
    info: { fg: tap.dark.text, icon: tap.dark.text, bg: 'rgba(255,255,255,0.06)', border: tap.dark.divider },
    success: { fg: tap.dark.text, icon: tap.green, bg: alpha(tap.green, 0.12), border: alpha(tap.green, 0.4) },
    warning: { fg: tap.dark.text, icon: '#FDB022', bg: 'rgba(253,176,34,0.10)', border: 'rgba(253,176,34,0.35)' },
    error: { fg: tap.dark.text, icon: '#F97066', bg: 'rgba(249,112,102,0.10)', border: 'rgba(249,112,102,0.35)' },
    chip: {
      default: { fg: tap.dark.text, bg: 'rgba(255,255,255,0.12)', border: tap.dark.divider },
      success: { fg: tap.green, bg: alpha(tap.green, 0.16) },
      warning: { fg: '#FDB022', bg: 'rgba(253,176,34,0.14)' },
      error: { fg: '#F97066', bg: 'rgba(249,112,102,0.10)' },
      info: { fg: tap.dark.text, bg: 'rgba(255,255,255,0.12)' },
    },
  },
} as const;

/**
 * Palette values that follow the active colour scheme.
 * With CSS variables on, theme.vars holds var(--mui-palette-...) references that switch with the mode;
 * without them, theme.palette already belongs to the active mode.
 */
const pal = (theme: Theme) => (theme.vars ?? theme).palette;

/** Applies `dark` styles in dark mode, using the console's colour-scheme setup. */
const dark = (theme: Theme, styles: CSSObject): CSSObject =>
  (theme.applyStyles ? theme.applyStyles('dark', styles) : {}) as CSSObject;

const focusRing: CSSObject = { outline: `2px solid ${tap.green}`, outlineOffset: 2 };

/* ---------- Custom typography variants ---------- */
declare module '@mui/material/styles' {
  interface TypographyVariants {
    metric: React.CSSProperties;
    mono: React.CSSProperties;
  }
  interface TypographyVariantsOptions {
    metric?: React.CSSProperties;
    mono?: React.CSSProperties;
  }
}
declare module '@mui/material/Typography' {
  interface TypographyPropsVariantOverrides {
    metric: true;
    mono: true;
  }
}

export const tapTheme = createTheme({
  cssVariables: { colorSchemeSelector: 'class' },
  colorSchemes: {
    light: {
      palette: {
        tap: compatLight,
        primary: { main: tap.green, light: tap.greenHover, dark: tap.greenDeep, contrastText: tap.ink },
        secondary: { main: tap.ink, light: tap.body, dark: '#000000', contrastText: tap.white },
        success: { main: tap.greenText, light: alpha(tap.green, 0.18), dark: '#2F4717', contrastText: tap.white },
        warning: { main: '#B54708', light: '#FEF0C7', dark: '#93370D', contrastText: tap.white },
        error: { main: '#B42318', light: '#FEE4E2', dark: '#912018', contrastText: tap.white },
        info: { main: '#475467', light: tap.subtle, dark: tap.ink, contrastText: tap.white },
        text: { primary: tap.ink, secondary: tap.secondary, disabled: tap.control },
        divider: tap.divider,
        background: { default: tap.white, paper: tap.white },
        action: {
          hover: 'rgba(36,36,36,0.05)',
          selected: alpha(tap.green, 0.18),
          focus: alpha(tap.green, 0.24),
          disabled: tap.control,
          disabledBackground: tap.divider,
        },
      },
    },
    dark: {
      palette: {
        tap: compatDark,
        primary: { main: tap.green, light: tap.greenHover, dark: tap.greenDeep, contrastText: tap.ink },
        secondary: { main: tap.dark.text, light: tap.white, dark: tap.border, contrastText: tap.ink },
        success: { main: tap.green, light: alpha(tap.green, 0.16), dark: tap.greenDeep, contrastText: tap.ink },
        warning: { main: '#FDB022', light: 'rgba(253,176,34,0.14)', dark: '#DC6803', contrastText: tap.ink },
        error: { main: '#F97066', light: 'rgba(249,112,102,0.14)', dark: '#FDA29B', contrastText: tap.ink }, // dark = hover, lighter on dark pages
        info: { main: '#D0D5DD', light: 'rgba(255,255,255,0.08)', dark: tap.white, contrastText: tap.ink },
        text: { primary: tap.dark.text, secondary: tap.dark.secondary, disabled: '#7C7C7C' },
        divider: tap.dark.divider,
        background: { default: tap.dark.bg, paper: tap.dark.paper },
        action: {
          hover: 'rgba(255,255,255,0.06)',
          selected: alpha(tap.green, 0.16),
          focus: alpha(tap.green, 0.24),
          disabled: '#7C7C7C',
          disabledBackground: 'rgba(255,255,255,0.12)',
        },
      },
    },
  },

  shape: { borderRadius: 8 },

  typography: {
    fontFamily: tap.fonts.text,
    fontWeightRegular: 400,
    fontWeightMedium: 500,
    fontWeightBold: 700,
    // Red Hat Display only for page titles, section titles and large numbers (24px and up)
    h1: { fontFamily: tap.fonts.display, fontSize: 28, lineHeight: 1.2, fontWeight: 700, letterSpacing: '-0.02em' },
    h2: { fontFamily: tap.fonts.display, fontSize: 24, lineHeight: 1.25, fontWeight: 700, letterSpacing: '-0.015em' },
    // Everything smaller is Red Hat Text
    h3: { fontSize: 20, lineHeight: 1.3, fontWeight: 600, letterSpacing: 0 },
    h4: { fontSize: 18, lineHeight: 1.35, fontWeight: 600, letterSpacing: 0 },
    h5: { fontSize: 16, lineHeight: 1.4, fontWeight: 600, letterSpacing: 0 },
    h6: { fontSize: 16, lineHeight: 1.4, fontWeight: 600, letterSpacing: 0 },
    subtitle1: { fontSize: 16, lineHeight: 1.5, fontWeight: 600 },
    subtitle2: { fontSize: 14, lineHeight: 1.45, fontWeight: 600 },
    body1: { fontSize: 16, lineHeight: 1.5 },
    body2: { fontSize: 14, lineHeight: 1.5 },
    button: { fontSize: 15, lineHeight: 1.2, fontWeight: 700, textTransform: 'none', letterSpacing: 0 },
    caption: { fontSize: 13, lineHeight: 1.45 },
    overline: { fontSize: 12, lineHeight: 1.5, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' },
    metric: { fontFamily: tap.fonts.display, fontSize: 32, lineHeight: 1.1, fontWeight: 700, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' },
    mono: { fontFamily: tap.fonts.mono, fontSize: 13, lineHeight: 1.5, fontWeight: 400 },
  },

  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: { WebkitFontSmoothing: 'antialiased', MozOsxFontSmoothing: 'grayscale' },
        '::selection': { background: alpha(tap.green, 0.35) },
      },
    },

    MuiTypography: {
      defaultProps: { variantMapping: { metric: 'p', mono: 'span' } },
    },

    /* ---------- Buttons ---------- */
    MuiButtonBase: { defaultProps: { disableRipple: true } },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: ({ theme }) => ({
          borderRadius: 8,
          gap: 8,
          whiteSpace: 'nowrap',
          '&.Mui-focusVisible': focusRing,
          '&.Mui-disabled': { color: pal(theme).text.disabled },
          // Loading: hide the label behind the spinner, keep the button's width
          '&.MuiButton-loading': { color: 'transparent' },
          '& .MuiButton-loadingIndicator': { color: pal(theme).text.disabled },
        }),
        sizeSmall: { minHeight: 32, padding: '0 12px', fontSize: 14 },
        sizeMedium: { minHeight: 40, padding: '0 16px', fontSize: 15 },
        sizeLarge: { minHeight: 48, padding: '0 24px', fontSize: 16 },
        // MUI 9 removed the colour-combo slots (containedPrimary, outlinedError, ...);
        // fold them into the base slot with v9's standalone colour classes.
        contained: ({ theme }) => ({
          '&.Mui-disabled': { backgroundColor: pal(theme).action.disabledBackground },
          '&.MuiButton-colorPrimary': {
            color: tap.ink,
            '&:hover': { backgroundColor: tap.greenHover },
          },
          '&.MuiButton-colorSecondary': {
            '&:hover': { backgroundColor: '#000000' },
            ...dark(theme, { '&:hover': { backgroundColor: tap.white } }),
          },
        }),
        // Outlined and text buttons use ink, never green text (green on white is 2.1:1)
        outlined: ({ theme }) => ({
          borderWidth: 1.5,
          borderColor: pal(theme).text.primary,
          color: pal(theme).text.primary,
          '&:hover': { borderWidth: 1.5, borderColor: pal(theme).text.primary, backgroundColor: pal(theme).action.hover },
          '&.Mui-disabled': { borderWidth: 1.5, borderColor: pal(theme).action.disabledBackground },
          '&.MuiButton-colorError': {
            borderColor: pal(theme).error.main,
            color: pal(theme).error.main,
            '&:hover': { borderColor: pal(theme).error.main, backgroundColor: alpha('#B42318', 0.06) },
          },
        }),
        text: ({ theme }) => ({
          color: pal(theme).text.primary,
          '&:hover': { backgroundColor: pal(theme).action.hover },
          '&.MuiButton-colorError': { color: pal(theme).error.main },
        }),
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: ({ theme }) => ({
          borderRadius: 8,
          color: pal(theme).text.secondary,
          '&:hover': { backgroundColor: pal(theme).action.hover, color: pal(theme).text.primary },
          '&.Mui-focusVisible': focusRing,
        }),
        sizeMedium: { width: 40, height: 40 },
        sizeSmall: { width: 32, height: 32 },
      },
    },
    MuiToggleButtonGroup: {
      styleOverrides: {
        root: ({ theme }) => ({ gap: 4, padding: 4, borderRadius: 10, backgroundColor: pal(theme).action.hover }),
        grouped: { border: 0, borderRadius: '7px !important', margin: 0 },
      },
    },
    MuiToggleButton: {
      styleOverrides: {
        root: ({ theme }) => ({
          textTransform: 'none',
          fontWeight: 600,
          fontSize: 14,
          gap: 6,
          padding: '6px 12px',
          color: pal(theme).text.secondary,
          '&.Mui-selected, &.Mui-selected:hover': {
            backgroundColor: pal(theme).background.paper,
            color: pal(theme).text.primary,
            boxShadow: `0 1px 2px rgba(36,36,36,0.12), 0 0 0 1px ${pal(theme).divider}`,
          },
          '&.Mui-focusVisible': focusRing,
          ...dark(theme, { '&.Mui-selected, &.Mui-selected:hover': { backgroundColor: tap.dark.raised, boxShadow: `0 0 0 1px ${tap.dark.divider}` } }),
        }),
      },
    },

    /* ---------- Links and navigation ---------- */
    MuiLink: {
      defaultProps: { underline: 'always' },
      styleOverrides: {
        root: ({ theme }) => ({
          color: pal(theme).text.primary,
          fontWeight: 600,
          textDecorationColor: 'currentColor',
          textUnderlineOffset: 3,
          '&:hover': { color: '#000000', ...dark(theme, { color: tap.white }) },
          '&.Mui-focusVisible, &:focus-visible': focusRing,
        }),
      },
    },
    MuiBreadcrumbs: {
      styleOverrides: {
        root: ({ theme }) => ({ fontSize: 14, color: pal(theme).text.secondary }),
        li: ({ theme }) => ({
          '& .MuiLink-root': { color: pal(theme).text.secondary, fontWeight: 500, textDecoration: 'none' },
          '& .MuiLink-root:hover': { color: pal(theme).text.primary, textDecoration: 'underline' },
        }),
        separator: { marginLeft: 6, marginRight: 6 },
      },
    },
    MuiAppBar: {
      defaultProps: { elevation: 0, color: 'inherit' },
      styleOverrides: {
        root: {
          backgroundColor: tap.header,
          color: tap.white,
          borderBottom: '1px solid rgba(255,255,255,0.08)',
          // Controls on the dark header
          '& .MuiIconButton-root': { color: '#E6E7E8' },
          '& .MuiIconButton-root:hover': { color: tap.white, backgroundColor: 'rgba(255,255,255,0.08)' },
        },
      },
    },
    MuiToolbar: {
      styleOverrides: { root: { minHeight: 64, '@media (min-width:600px)': { minHeight: 64 } } },
    },
    MuiDrawer: {
      styleOverrides: {
        paper: ({ theme }) => ({
          backgroundColor: pal(theme).background.default,
          borderRight: `1px solid ${pal(theme).divider}`,
          backgroundImage: 'none',
        }),
      },
    },
    MuiListSubheader: {
      styleOverrides: {
        root: ({ theme }) => ({
          ...theme.typography.overline,
          lineHeight: '32px',
          color: pal(theme).text.secondary,
          backgroundColor: 'transparent',
          paddingLeft: 20,
        }),
      },
    },
    MuiListItemButton: {
      styleOverrides: {
        root: ({ theme }) => ({
          minHeight: 40,
          margin: '1px 8px',
          padding: '0 12px',
          borderRadius: 8,
          color: pal(theme).text.primary,
          '&:hover': { backgroundColor: pal(theme).action.hover },
          '&.Mui-selected, &.Mui-selected:hover': { backgroundColor: pal(theme).action.selected },
          '&.Mui-selected .MuiListItemText-primary': { fontWeight: 600 },
          '&.Mui-selected .MuiListItemIcon-root': { color: tap.greenText, ...dark(theme, { color: tap.green }) },
          '&.Mui-focusVisible': { ...focusRing, outlineOffset: -2, backgroundColor: 'transparent' },
        }),
      },
    },
    MuiListItemIcon: {
      styleOverrides: { root: ({ theme }) => ({ minWidth: 34, color: pal(theme).text.secondary }) },
    },
    MuiListItemText: {
      styleOverrides: { primary: { fontSize: 15, fontWeight: 500, lineHeight: 1.4 } },
    },
    MuiTabs: {
      styleOverrides: {
        root: ({ theme }) => ({ minHeight: 44, borderBottom: `1px solid ${pal(theme).divider}` }),
        indicator: { height: 3, borderRadius: 3, backgroundColor: tap.green },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: ({ theme }) => ({
          minHeight: 44,
          padding: '0 4px',
          marginRight: 24,
          minWidth: 0,
          textTransform: 'none',
          fontSize: 15,
          fontWeight: 600,
          color: pal(theme).text.secondary,
          '&.Mui-selected': { color: pal(theme).text.primary },
          '&.Mui-focusVisible': { ...focusRing, outlineOffset: -2 },
        }),
      },
    },

    /* ---------- Surfaces ---------- */
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: { backgroundImage: 'none' },
        rounded: { borderRadius: 12 },
        outlined: ({ theme }) => ({ borderColor: pal(theme).divider }),
      },
    },
    MuiCard: {
      defaultProps: { variant: 'outlined' },
      styleOverrides: { root: { borderRadius: 12 } },
    },
    MuiCardContent: {
      styleOverrides: { root: { padding: 20, '&:last-child': { paddingBottom: 20 } } },
    },
    MuiCardActionArea: {
      styleOverrides: {
        root: ({ theme }) => ({
          borderRadius: 12,
          '&:hover .MuiCardActionArea-focusHighlight': { opacity: 0 },
          '&:hover': { backgroundColor: pal(theme).action.hover },
          '&.Mui-focusVisible': { ...focusRing, outlineOffset: -2 },
        }),
      },
    },
    MuiDivider: { styleOverrides: { root: ({ theme }) => ({ borderColor: pal(theme).divider }) } },
    MuiMenu: {
      styleOverrides: {
        paper: ({ theme }) => ({
          marginTop: 6,
          borderRadius: 10,
          border: `1px solid ${pal(theme).divider}`,
          boxShadow: '0 12px 32px rgba(36,36,36,0.14)',
          ...dark(theme, { backgroundColor: tap.dark.raised, boxShadow: '0 12px 32px rgba(0,0,0,0.5)' }),
        }),
        list: { padding: 6 },
      },
    },
    MuiMenuItem: {
      styleOverrides: {
        root: ({ theme }) => ({
          minHeight: 40,
          borderRadius: 6,
          fontSize: 15,
          '&.Mui-selected, &.Mui-selected:hover': { backgroundColor: pal(theme).action.selected },
          '&.Mui-focusVisible': { backgroundColor: pal(theme).action.hover, outline: `2px solid ${tap.green}`, outlineOffset: -2 },
        }),
      },
    },
    MuiPopover: {
      styleOverrides: {
        paper: ({ theme }) => ({
          borderRadius: 12,
          border: `1px solid ${pal(theme).divider}`,
          boxShadow: '0 12px 32px rgba(36,36,36,0.14)',
          ...dark(theme, { backgroundColor: tap.dark.raised, boxShadow: '0 12px 32px rgba(0,0,0,0.5)' }),
        }),
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: ({ theme }) => ({
          borderRadius: 16,
          boxShadow: '0 24px 64px rgba(36,36,36,0.24)',
          ...dark(theme, { backgroundColor: tap.dark.raised, border: `1px solid ${tap.dark.divider}` }),
        }),
      },
    },
    MuiBackdrop: {
      styleOverrides: { root: { '&:not(.MuiBackdrop-invisible)': { backgroundColor: 'rgba(26,26,26,0.6)' } } },
    },
    MuiDialogTitle: {
      styleOverrides: { root: { fontSize: 20, lineHeight: 1.3, fontWeight: 600, padding: '24px 24px 8px' } },
    },
    MuiDialogContent: { styleOverrides: { root: { padding: '8px 24px 16px' } } },
    MuiDialogActions: { styleOverrides: { root: { padding: '8px 24px 24px', gap: 8, '& > :not(style) ~ :not(style)': { marginLeft: 0 } } } },
    MuiTooltip: {
      defaultProps: { arrow: true },
      styleOverrides: {
        tooltip: ({ theme }) => ({
          backgroundColor: tap.ink,
          color: tap.white,
          fontSize: 13,
          lineHeight: 1.45,
          fontWeight: 500,
          padding: '6px 10px',
          borderRadius: 6,
          ...dark(theme, { backgroundColor: tap.dark.text, color: tap.ink }),
        }),
        arrow: ({ theme }) => ({ color: tap.ink, ...dark(theme, { color: tap.dark.text }) }),
      },
    },

    /* ---------- Feedback ---------- */
    MuiAlert: {
      defaultProps: { variant: 'standard' },
      styleOverrides: {
        root: ({ theme, ownerState }) => {
          const sev = (ownerState.severity ?? 'success') as 'info' | 'success' | 'warning' | 'error';
          const l = status.light[sev];
          const d = status.dark[sev];
          return {
            borderRadius: 12,
            padding: '10px 16px',
            alignItems: 'center',
            fontSize: 15,
            lineHeight: 1.5,
            color: l.fg,
            backgroundColor: l.bg,
            border: `1px solid ${l.border}`,
            '& .MuiAlert-icon': { color: l.icon, opacity: 1, padding: '6px 0' },
            ...dark(theme, { color: d.fg, backgroundColor: d.bg, border: `1px solid ${d.border}`, '& .MuiAlert-icon': { color: d.icon } }),
          };
        },
        message: { padding: '6px 0' },
        action: { paddingTop: 0, marginRight: 0, alignItems: 'center' },
      },
    },
    MuiAlertTitle: { styleOverrides: { root: { fontSize: 15, fontWeight: 700, marginBottom: 2 } } },
    MuiChip: {
      styleOverrides: {
        root: ({ theme, ownerState }) => {
          const key = (['success', 'warning', 'error', 'info'].includes(String(ownerState.color)) ? ownerState.color : 'default') as
            'default' | 'success' | 'warning' | 'error' | 'info';
          const l = status.light.chip[key];
          const d = status.dark.chip[key];
          const outlined = ownerState.variant === 'outlined';
          return {
            borderRadius: 999,
            fontWeight: 600,
            fontSize: 13,
            height: 28,
            color: l.fg,
            backgroundColor: outlined ? 'transparent' : l.bg,
            border: outlined ? `1px solid ${pal(theme).divider}` : 'none',
            '& .MuiChip-icon': { color: 'inherit', marginLeft: 8 },
            '&.MuiChip-clickable:hover': { backgroundColor: outlined ? pal(theme).action.hover : alpha(tap.ink, 0.1) },
            '&.Mui-focusVisible': { ...focusRing, backgroundColor: outlined ? 'transparent' : l.bg },
            ...dark(theme, { color: d.fg, backgroundColor: outlined ? 'transparent' : d.bg }),
          };
        },
        sizeSmall: { height: 24, fontSize: 12, '& .MuiChip-label': { paddingLeft: 8, paddingRight: 8 } },
        label: { paddingLeft: 10, paddingRight: 10 },
      },
    },
    MuiBadge: {
      styleOverrides: {
        standard: { fontWeight: 700, fontSize: 11, minWidth: 18, height: 18, padding: '0 5px' },
        dot: { minWidth: 8, width: 8, height: 8, padding: 0, borderRadius: 4 },
        colorPrimary: { color: tap.ink },
      },
    },
    MuiAvatar: {
      styleOverrides: {
        root: { width: 36, height: 36, fontSize: 15, fontWeight: 700 },
        colorDefault: { backgroundColor: tap.green, color: tap.ink },
      },
    },
    MuiLinearProgress: {
      styleOverrides: {
        root: ({ theme }) => ({
          height: 8,
          borderRadius: 999,
          backgroundColor: pal(theme).divider,
          '&.MuiLinearProgress-colorPrimary .MuiLinearProgress-bar': { backgroundColor: tap.green },
        }),
        bar: { borderRadius: 999 },
      },
    },
    MuiCircularProgress: { defaultProps: { color: 'inherit' } },
    MuiSkeleton: {
      styleOverrides: {
        root: ({ theme }) => ({ backgroundColor: 'rgba(36,36,36,0.08)', ...dark(theme, { backgroundColor: 'rgba(255,255,255,0.08)' }) }),
        rounded: { borderRadius: 8 },
      },
    },

    /* ---------- Forms: label above the field, as on the website ---------- */
    MuiTextField: {
      defaultProps: { slotProps: { inputLabel: { shrink: true } } },
    },
    MuiFormControl: {
      styleOverrides: { root: { gap: 6 } },
    },
    MuiInputLabel: {
      defaultProps: { shrink: true },
      styleOverrides: {
        root: ({ theme }) => ({
          position: 'static',
          transform: 'none',
          maxWidth: '100%',
          fontSize: 14,
          lineHeight: 1.4,
          fontWeight: 600,
          color: pal(theme).text.primary,
          '&.Mui-focused': { color: pal(theme).text.primary },
          '&.Mui-error': { color: pal(theme).text.primary },
          '&.Mui-disabled': { color: pal(theme).text.disabled },
          '& .MuiFormLabel-asterisk': { color: pal(theme).text.secondary },
        }),
      },
    },
    MuiFormLabel: {
      styleOverrides: {
        root: ({ theme }) => ({ fontSize: 14, fontWeight: 600, color: pal(theme).text.primary, '&.Mui-focused': { color: pal(theme).text.primary } }),
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: ({ theme }) => ({
          borderRadius: 8,
          backgroundColor: pal(theme).background.paper,
          '& .MuiOutlinedInput-notchedOutline': { top: 0, borderColor: tap.control, transition: 'border-color .15s ease' },
          '& .MuiOutlinedInput-notchedOutline legend': { display: 'none' },
          '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: pal(theme).text.secondary },
          '&.Mui-focused': { boxShadow: `0 0 0 3px ${alpha(tap.green, 0.45)}` },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderWidth: 1, borderColor: pal(theme).text.primary },
          '&.Mui-error .MuiOutlinedInput-notchedOutline': { borderColor: pal(theme).error.main },
          '&.Mui-error.Mui-focused': { boxShadow: `0 0 0 3px ${alpha('#B42318', 0.2)}` },
          '&.Mui-disabled': { backgroundColor: pal(theme).action.hover },
          '&.Mui-disabled .MuiOutlinedInput-notchedOutline': { borderColor: pal(theme).divider },
          // MUI 9 removed inputSizeSmall; scope the small padding via the size class on the root.
          '&.MuiInputBase-sizeSmall .MuiOutlinedInput-input': { padding: '8px 12px', fontSize: 15, lineHeight: '22px' },
          ...dark(theme, {
            backgroundColor: tap.dark.bg,
            '& .MuiOutlinedInput-notchedOutline': { top: 0, borderColor: tap.dark.control },
          }),
        }),
        input: { height: 'auto', padding: '12px 14px', fontSize: 16, lineHeight: '22px' },
        adornedStart: { paddingLeft: 12, '& .MuiOutlinedInput-input': { paddingLeft: 0 } },
      },
    },
    MuiInputBase: {
      styleOverrides: {
        input: ({ theme }) => ({
          // Placeholder is lighter than typed text so the two never look alike
          '&::placeholder': { color: '#737373', opacity: 1, ...dark(theme, { color: '#8C8C8C' }) }, // 4.7:1 light, 5.2:1 dark
        }),
      },
    },
    MuiInput: {
      styleOverrides: {
        underline: ({ theme }) => ({
          '&:before': { borderBottomColor: tap.control },
          '&:hover:not(.Mui-disabled, .Mui-error):before': { borderBottomColor: pal(theme).text.primary },
          '&:after': { borderBottomColor: pal(theme).text.primary },
        }),
      },
    },
    MuiInputAdornment: {
      styleOverrides: { root: ({ theme }) => ({ color: pal(theme).text.secondary }) },
    },
    MuiFormHelperText: {
      styleOverrides: {
        root: ({ theme }) => ({
          margin: 0,
          fontSize: 13,
          lineHeight: 1.5,
          color: pal(theme).text.secondary,
          '&.Mui-error': { color: pal(theme).error.main },
        }),
      },
    },
    MuiSelect: {
      styleOverrides: { icon: ({ theme }) => ({ color: pal(theme).text.secondary }) },
    },
    MuiAutocomplete: {
      styleOverrides: {
        paper: ({ theme }) => ({
          marginTop: 6,
          borderRadius: 10,
          border: `1px solid ${pal(theme).divider}`,
          boxShadow: '0 12px 32px rgba(36,36,36,0.14)',
          ...dark(theme, { backgroundColor: tap.dark.raised }),
        }),
        option: { minHeight: 40, fontSize: 15 },
        groupLabel: ({ theme }) => ({ ...theme.typography.overline, color: pal(theme).text.secondary, lineHeight: '32px' }),
      },
    },
    MuiFormControlLabel: {
      styleOverrides: { label: { fontSize: 15 } },
    },
    // Selected radios and switches use ink in light mode: green on white is too faint (2.1:1)
    MuiRadio: {
      styleOverrides: {
        root: ({ theme }) => ({
          color: tap.control,
          '&.Mui-checked': { color: tap.ink },
          '&.Mui-focusVisible': { outline: `2px solid ${tap.green}` },
          ...dark(theme, { color: tap.dark.control, '&.Mui-checked': { color: tap.green } }),
        }),
      },
    },
    MuiCheckbox: {
      styleOverrides: {
        root: ({ theme }) => ({
          color: tap.control,
          '&.Mui-checked, &.MuiCheckbox-indeterminate': { color: tap.ink },
          ...dark(theme, { color: tap.dark.control, '&.Mui-checked, &.MuiCheckbox-indeterminate': { color: tap.green } }),
        }),
      },
    },
    MuiSwitch: {
      styleOverrides: {
        root: { width: 48, height: 28, padding: 0, margin: 6 },
        switchBase: ({ theme }) => ({
          padding: 3,
          color: tap.white,
          '&.Mui-checked': { transform: 'translateX(20px)', color: tap.white },
          '&.Mui-checked + .MuiSwitch-track': { backgroundColor: tap.greenDeep, opacity: 1 },
          '&.Mui-focusVisible + .MuiSwitch-track': { outline: `2px solid ${tap.green}`, outlineOffset: 2 },
          '&.Mui-disabled + .MuiSwitch-track': { opacity: 0.4 },
          ...dark(theme, { '&.Mui-checked + .MuiSwitch-track': { backgroundColor: tap.green } }),
        }),
        thumb: { width: 22, height: 22, boxShadow: '0 1px 2px rgba(0,0,0,0.25)' },
        track: ({ theme }) => ({ borderRadius: 999, backgroundColor: tap.control, opacity: 1, ...dark(theme, { backgroundColor: 'rgba(255,255,255,0.32)' }) }),
      },
    },

    /* ---------- Tables ---------- */
    MuiTableCell: {
      styleOverrides: {
        root: ({ theme }) => ({ borderBottom: `1px solid ${pal(theme).divider}`, padding: '12px 16px', fontSize: 15 }),
        head: ({ theme }) => ({ fontSize: 13, fontWeight: 600, color: pal(theme).text.secondary, paddingTop: 10, paddingBottom: 10, whiteSpace: 'nowrap' }),
        sizeSmall: { padding: '8px 12px', fontSize: 14 },
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: ({ theme }) => ({ '&.MuiTableRow-hover:hover': { backgroundColor: pal(theme).action.hover } }),
      },
    },
  },
});

/* ---------- Ready-made styles for the console shell (use with sx) ---------- */
export const tapSx = {
  /** Search field in the dark header */
  headerSearch: {
    '& .MuiOutlinedInput-root': {
      height: 40,
      color: tap.white,
      backgroundColor: 'rgba(255,255,255,0.08)',
      '& .MuiOutlinedInput-notchedOutline': { border: 'none' },
      '&:hover': { backgroundColor: 'rgba(255,255,255,0.12)' },
      '&.Mui-focused': { backgroundColor: 'rgba(255,255,255,0.12)', boxShadow: `0 0 0 2px ${tap.green}` },
    },
    '& .MuiInputBase-input::placeholder': { color: tap.border, opacity: 1 },
    '& .MuiInputAdornment-root, & .MuiAutocomplete-popupIndicator': { color: tap.border },
  },
  /** Small pills in the header (customer ID, project switcher) */
  headerPill: {
    height: 32,
    color: tap.white,
    borderColor: 'rgba(255,255,255,0.24)',
    fontWeight: 600,
    '&:hover': { borderColor: 'rgba(255,255,255,0.5)', backgroundColor: 'rgba(255,255,255,0.06)' },
  },
  /** Dark summary panel (billing estimate, explore catalogue) */
  darkPanel: {
    backgroundColor: tap.ink,
    color: tap.white,
    border: 'none',
    '& .MuiTypography-root': { color: 'inherit' },
  },
} as const;

export default tapTheme;
