import { Box } from "@mui/material";

/** The TMC logo: dark lettering for light surfaces, white for the dark-green hero. */
export function TmcLogo({ inverse = false, height = 26 }: { inverse?: boolean; height?: number }) {
  return (
    <Box
      component="img"
      src={inverse ? "/tmc-logo-white.png" : "/tmc-logo.png"}
      alt="TMC"
      sx={{ height, width: "auto", display: "block" }}
    />
  );
}
