import Alert from "@mui/material/Alert";
import Snackbar from "@mui/material/Snackbar";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

type Severity = "success" | "error" | "info" | "warning";
const Ctx = createContext<(message: string, severity?: Severity) => void>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string; severity: Severity } | null>(null);
  const push = useCallback((message: string, severity: Severity = "info") => setToast({ message, severity }), []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <Snackbar open={toast !== null} autoHideDuration={5000} onClose={() => setToast(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
        {toast ? <Alert severity={toast.severity} variant="filled" onClose={() => setToast(null)}>{toast.message}</Alert> : undefined}
      </Snackbar>
    </Ctx.Provider>
  );
}

export function useToast() { return useContext(Ctx); }
