import Button from "@mui/material/Button";
import { Link as RouterLink } from "react-router-dom";

export default function NotFound() {
  return (
    <div style={{ textAlign: "center", padding: "64px 16px" }}>
      <h1>Page not found</h1>
      <p className="muted">There is nothing at this address.</p>
      <Button component={RouterLink} to="/" variant="contained" color="inherit">Go to the start</Button>
    </div>
  );
}
