import { createTheme } from "@mui/material/styles";

export const brand = {
  green: "#8AC441",
  greenDark: "#6FA22E",
  greenSoft: "#EEF6E4",
  greenTint: "#F6FAF1",
  ink: "#002C27",
  inkSoft: "#4A5F5C",
  line: "#E1E7E4",
  canvas: "#FFFFFF",
  amber: "#F0A030",
  sage: "#B9DC8E",
};

export const theme = createTheme({
  palette: {
    primary: { main: brand.green, dark: brand.greenDark, contrastText: "#FFFFFF" },
    secondary: { main: brand.ink, contrastText: "#FFFFFF" },
    text: { primary: brand.ink, secondary: brand.inkSoft },
    divider: brand.line,
    background: { default: brand.canvas, paper: "#FFFFFF" },
    success: { main: "#4E9A2A" },
    warning: { main: brand.amber },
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
    MuiPaper: { defaultProps: { elevation: 0 } },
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
