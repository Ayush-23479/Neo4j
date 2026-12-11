import Button from "@mui/material/Button";
import { Component, type ErrorInfo, type ReactNode } from "react";

export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error("UI error", error.message, info.componentStack); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main style={{ maxWidth: 520, margin: "80px auto", padding: 16, textAlign: "center" }}>
        <h1>Something went wrong</h1>
        <p>The page hit an unexpected problem. Your data is safe. Reload to try again.</p>
        <Button variant="contained" color="inherit" onClick={() => window.location.assign("/")}>Reload</Button>
      </main>
    );
  }
}
