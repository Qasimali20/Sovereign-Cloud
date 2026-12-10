// The console theme now lives in `tapTheme.ts` (the TAP design-system drop-in).
// This module keeps the historical import surface stable: existing code imports
// `theme` (the MUI theme) and `brand` (the token->CSS-var helper) from here.
export { tapTheme as theme, brand, tap, tapSx } from "./tapTheme";
export type { TapTokens } from "./tapTheme";
