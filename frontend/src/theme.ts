import { createTheme } from "@mui/material/styles";

// GlassRail look: soft grey page, white cards, black pill buttons, rail-blue accents.
// Layout ideas follow modern payment dashboards; the brand, colours and logo are our own.
export const INK = "#0B1220";
export const RAIL = "#1A73E8";
export const ICE = "#E8F1FC";
export const GREY = "#F0F2F5";
export const GRADIENT_INFO = "linear-gradient(195deg, #49a3f1, #1a73e8)";
export const GRADIENT_DARK = "linear-gradient(195deg, #42424a, #191919)";

export type Mode = "light" | "dark";

export function makeTheme(mode: Mode) {
  const dark = mode === "dark";
  return createTheme({
    palette: {
      mode,
      primary: { main: dark ? "#7DB3FF" : RAIL },
      error: { main: dark ? "#F87171" : "#B91C1C" },
      warning: { main: dark ? "#FBBF24" : "#B45309" },
      success: { main: dark ? "#4ADE80" : "#15803D" },
      background: { default: dark ? "#0B1220" : GREY, paper: dark ? "#111B2E" : "#FFFFFF" },
      text: { primary: dark ? "#E5EDF9" : INK, secondary: dark ? "#A8B5CB" : "#475569" },
    },
    shape: { borderRadius: 16 },
    typography: {
      fontFamily: 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      button: { textTransform: "none", fontWeight: 700 },
      h1: { fontWeight: 800 }, h2: { fontWeight: 800 }, h3: { fontWeight: 700 },
    },
    components: {
      MuiButton: { styleOverrides: { root: { borderRadius: 999, paddingInline: 20, transition: "background-color .2s ease, box-shadow .2s ease, transform .15s ease", "&:active": { transform: "scale(.97)" } } } },
      MuiOutlinedInput: { styleOverrides: { root: { borderRadius: 12, transition: "box-shadow .2s ease", "&.Mui-focused": { boxShadow: "0 0 0 3px rgba(26,115,232,.18)" } } } },
      MuiPaper: { styleOverrides: { root: { backgroundImage: "none" } } },
      MuiCard: { defaultProps: { variant: "outlined" } },
    },
  });
}
