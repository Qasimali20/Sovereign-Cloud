import { Box, LinearProgress, Stack, Typography } from "@mui/material";
import { useEffect, useState } from "react";

import { brand } from "../theme";
import { TmcLogo } from "./Brand";

/** Whether the user has asked the system for reduced motion. The branded loader honours it by showing the
 *  static logo with just the progress bar, never the pulse. */
export function usePrefersReducedMotion(): boolean {
  const query = "(prefers-reduced-motion: reduce)";
  const [reduced, setReduced] = useState(
    () => typeof window !== "undefined" && window.matchMedia(query).matches,
  );
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setReduced(mql.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

/** True only once `active` has stayed true for `delayMs`, so the loader shows only on waits worth marking
 *  (the spec: over 400 ms). A quick action finishes before anything appears. */
export function useSlowPending(active: boolean, delayMs = 400): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!active) {
      setSlow(false);
      return;
    }
    const id = window.setTimeout(() => setSlow(true), delayMs);
    return () => window.clearTimeout(id);
  }, [active, delayMs]);
  return slow;
}

/**
 * The TMC branded wait indicator: the logo with a gentle pulse and a thin progress bar. Used for full-page
 * loads and long actions (placing an order, uploading a proof, approving a payment). In-page data should use
 * skeletons instead. With reduced motion the logo is static and only the bar shows.
 */
export function BrandedLoader({
  message,
  variant = "inline",
}: {
  message?: string;
  variant?: "inline" | "fullscreen" | "overlay";
}) {
  const reduced = usePrefersReducedMotion();
  const body = (
    <Stack sx={{ alignItems: "center", gap: 2 }}>
      <Box
        sx={{
          animation: reduced ? "none" : "tapLogoPulse 1.2s ease-in-out infinite",
          "@keyframes tapLogoPulse": {
            "0%, 100%": { opacity: 1, transform: "scale(1)" },
            "50%": { opacity: 0.55, transform: "scale(0.97)" },
          },
        }}
      >
        <TmcLogo height={34} />
      </Box>
      <LinearProgress
        sx={{
          width: 168,
          height: 3,
          borderRadius: 2,
          bgcolor: brand.muted,
          "& .MuiLinearProgress-bar": { bgcolor: brand.green },
        }}
      />
      {message && (
        <Typography variant="body2" color="text.secondary">
          {message}
        </Typography>
      )}
    </Stack>
  );

  if (variant === "inline") return <Box sx={{ py: 8, display: "grid", placeItems: "center" }}>{body}</Box>;

  return (
    <Box
      sx={{
        position: variant === "fullscreen" ? "fixed" : "absolute",
        inset: 0,
        display: "grid",
        placeItems: "center",
        zIndex: (t) => t.zIndex.modal + 1,
        bgcolor: variant === "overlay" ? "rgba(0,0,0,0.35)" : brand.canvas,
        backdropFilter: variant === "overlay" ? "blur(2px)" : undefined,
      }}
    >
      {variant === "overlay" ? (
        <Box sx={{ bgcolor: brand.surface, p: 4, borderRadius: 2, boxShadow: 6 }}>{body}</Box>
      ) : (
        body
      )}
    </Box>
  );
}
