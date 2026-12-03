import DarkModeOutlined from "@mui/icons-material/DarkModeOutlined";
import LightModeOutlined from "@mui/icons-material/LightModeOutlined";
import { IconButton, Tooltip, type IconButtonProps } from "@mui/material";
import { useColorScheme } from "@mui/material/styles";

/**
 * One-click switch between the light and dark themes. It flips whatever is showing now, including when the
 * mode is "System", and the choice is remembered per browser. ("System" stays available in the account menu.)
 */
export function ThemeToggle({ sx }: { sx?: IconButtonProps["sx"] }) {
  const { mode, systemMode, setMode } = useColorScheme();
  const showing = (mode === "system" ? systemMode : mode) ?? "light";
  const next = showing === "dark" ? "light" : "dark";
  const label = next === "dark" ? "Switch to dark theme" : "Switch to light theme";
  return (
    <Tooltip title={label}>
      <IconButton aria-label={label} onClick={() => setMode(next)} sx={sx}>
        {next === "dark" ? <DarkModeOutlined /> : <LightModeOutlined />}
      </IconButton>
    </Tooltip>
  );
}
