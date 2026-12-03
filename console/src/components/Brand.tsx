import { Box } from "@mui/material";

/**
 * The TMC logo. `inverse` is for the always-dark hero panels. Without it the logo follows the colour scheme:
 * both images are in the page and CSS shows the right one, so switching modes never flashes or re-renders.
 */
export function TmcLogo({ inverse = false, height = 26 }: { inverse?: boolean; height?: number }) {
  const img = { height, width: "auto" } as const;
  if (inverse) return <Box component="img" src="/tmc-logo-white.png" alt="TMC" sx={{ ...img, display: "block" }} />;
  return (
    <>
      <Box component="img" src="/tmc-logo.png" alt="TMC" sx={{ ...img, display: "block", "html.dark &": { display: "none" } }} />
      <Box
        component="img"
        src="/tmc-logo-white.png"
        alt=""
        aria-hidden
        sx={{ ...img, display: "none", "html.dark &": { display: "block" } }}
      />
    </>
  );
}
