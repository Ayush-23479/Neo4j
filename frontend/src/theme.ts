import { createTheme } from "@mui/material/styles";

// Look and feel inspired by Material Dashboard (MIT licensed, Creative Tim): soft grey page,
// dark sidebar, blue gradient accents. System fonts only: the CSP allows no external fonts.
export const GRADIENT_INFO = "linear-gradient(195deg, #49a3f1, #1a73e8)";
export const GRADIENT_DARK = "linear-gradient(195deg, #42424a, #191919)";

export const theme = createTheme({
  palette: {
    primary: { main: "#1a73e8" },
    error: { main: "#b91c1c" },
    background: { default: "#f0f2f5" },
    text: { primary: "#344767", secondary: "#475569" },
  },
  shape: { borderRadius: 12 },
  typography: {
    fontFamily: 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    button: { textTransform: "none", fontWeight: 600 },
  },
});