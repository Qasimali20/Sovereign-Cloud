// One palette, two colour schemes. Every console colour is a token defined here for light and dark; MUI
// turns each into a CSS variable (--mui-palette-tap-<token>) under the html.light / html.dark class, so a
// component writes `brand.line` once and gets the right colour in both modes without re-rendering.

import { createTheme } from "@mui/material/styles";

interface TapTokens {
  green: string; // TMC green: accents, primary buttons
  greenDark: string; // green used as text or on hover
  greenSoft: string; // selected navigation, chips, highlighted panels
  greenTint: string; // the faintest green wash
  avatar: string; // avatar background (white letter)
  ink: string; // strong text
  inkSoft: string; // secondary text
  line: string; // borders and dividers
  canvas: string; // page background
  surface: string; // cards, menus, app bar
  muted: string; // neutral fills: inputs, inline code, empty bar tracks
  amber: string;
  sage: string;
  hero: string; // the dark-green panels (sign-in, banners, bill header); dark in both modes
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

declare module "@mui/material/styles" {
  interface Palette {
    tap: TapTokens;
  }
  interface PaletteOptions {
    tap?: TapTokens;
  }
}

const light: TapTokens = {
  green: "#8AC441",
  greenDark: "#5E8F24",
  greenSoft: "#EEF6E4",
  greenTint: "#F6FAF1",
  avatar: "#6FA22E",
  ink: "#002C27",
  inkSoft: "#4A5F5C",
  line: "#E1E7E4",
  canvas: "#FFFFFF",
  surface: "#FFFFFF",
  muted: "#EEF1F0",
  amber: "#F0A030",
  sage: "#B9DC8E",
  hero: "#002C27",
  heroText: "#FFFFFF",
  heroMuted: "#B9CFC8",
  heroSubtle: "#D7E5E0",
  codeBg: "#002C27",
  codeText: "#E6F2DA",
  okText: "#2F6B12",
  warnText: "#8A5A00",
  warnBg: "#FFF4E0",
  errText: "#A12B2B",
  errBg: "#FDECEC",
};

const dark: TapTokens = {
  green: "#8AC441",
  greenDark: "#A6D66A",
  greenSoft: "#1E2C1B",
  greenTint: "#162117",
  avatar: "#5E8F24",
  ink: "#E4EEEA",
  inkSoft: "#9DB2AC",
  line: "#26342F",
  canvas: "#0E1513",
  surface: "#151F1C",
  muted: "#1F2B27",
  amber: "#F0A030",
  sage: "#7FA65A",
  hero: "#0A2622",
  heroText: "#FFFFFF",
  heroMuted: "#B9CFC8",
  heroSubtle: "#D7E5E0",
  codeBg: "#08110F",
  codeText: "#E6F2DA",
  okText: "#A6D66A",
  warnText: "#F3C26B",
  warnBg: "#352914",
  errText: "#F19A9A",
  errBg: "#3A1A1A",
};

/** Token references for sx props, e.g. `border: \`1px solid ${brand.line}\``. They follow the active mode. */
export const brand = Object.fromEntries(
  Object.keys(light).map((key) => [key, `var(--mui-palette-tap-${key})`]),
) as { [K in keyof TapTokens]: string };

const palette = (t: TapTokens, mode: "light" | "dark") => ({
  tap: t,
  primary: { main: t.green, dark: mode === "light" ? "#6FA22E" : "#9FD45A", contrastText: "#FFFFFF" },
  secondary: { main: t.ink, contrastText: t.canvas },
  text: { primary: t.ink, secondary: t.inkSoft },
  divider: t.line,
  background: { default: t.canvas, paper: t.surface },
  success: { main: mode === "light" ? "#4E9A2A" : "#7DBE4E" },
  warning: { main: t.amber },
});

export const theme = createTheme({
  cssVariables: { colorSchemeSelector: "class" },
  colorSchemes: {
    light: { palette: palette(light, "light") },
    dark: { palette: palette(dark, "dark") },
  },
  shape: { borderRadius: 8 },
  typography: {
    fontFamily: '"Open Sans", system-ui, sans-serif',
    h4: { fontWeight: 600, fontSize: "1.75rem", letterSpacing: "-0.01em" },
    h5: { fontWeight: 600, fontSize: "1.3rem" },
    h6: { fontWeight: 600, fontSize: "1.05rem" },
    subtitle2: { fontWeight: 600 },
    overline: { fontWeight: 600, letterSpacing: "0.06em", lineHeight: 1.6 },
    button: { textTransform: "none", fontWeight: 600 },
  },
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: { root: { borderRadius: 6 } },
    },
    MuiPaper: { defaultProps: { elevation: 0 }, styleOverrides: { root: { backgroundImage: "none" } } },
    MuiCard: {
      defaultProps: { variant: "outlined" },
      styleOverrides: { root: { borderColor: brand.line, borderRadius: 10 } },
    },
    MuiTextField: { defaultProps: { size: "small", fullWidth: true } },
    MuiSelect: { defaultProps: { size: "small" } },
    MuiTableCell: { styleOverrides: { head: { fontWeight: 600, color: brand.inkSoft } } },
    MuiChip: { styleOverrides: { root: { fontWeight: 600 } } },
  },
});
