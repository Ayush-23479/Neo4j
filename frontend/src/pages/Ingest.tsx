import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useSession } from "../session";
import type { IngestKind, IngestResult } from "../types";

const NOW = "2026-11-20T12:00:00Z";
const XML_PACS008 = '<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pacs.008.001.08"><FIToFICstmrCdtTrf><GrpHdr><MsgId>DEMO-MSG-1</MsgId><CreDtTm>2026-11-20T12:00:00Z</CreDtTm></GrpHdr><CdtTrfTxInf><PmtId><EndToEndId>DEMO-E2E-1</EndToEndId><UETR>11111111-2222-4333-8444-555555555501</UETR></PmtId><IntrBkSttlmAmt Ccy="EUR">120.00</IntrBkSttlmAmt><Dbtr><Nm>Synthetic Payer</Nm></Dbtr><Cdtr><Nm>Synthetic Payee</Nm></Cdtr></CdtTrfTxInf></FIToFICstmrCdtTrf></Document>';

export interface Kind { id: IngestKind; label: string; max: number; example: string }

const KINDS: Kind[] = [
  { id: "payment", label: "Payment", max: 65536, example: JSON.stringify({ uetr: "11111111-2222-4333-8444-555555555501", endToEndId: "DEMO-E2E-1", amount: "120.00", currency: "EUR", payerId: "P-FA-001", payeeId: "P-FA-001", createdAt: NOW }, null, 2) },
  { id: "paypal-event", label: "PayPal sandbox event", max: 65536, example: JSON.stringify({ eventId: "WH-DEMO-1", type: "PAYMENT.CAPTURE.COMPLETED", ts: NOW, customId: "DEMO-E2E-1", amount: "120.00", currency: "EUR" }, null, 2) },
  { id: "bank-message", label: "Bank message (JSON)", max: 65536, example: JSON.stringify({ msgId: "DEMO-MSG-1", type: "pacs.008", ts: NOW, uetr: "11111111-2222-4333-8444-555555555501", endToEndId: "DEMO-E2E-1", amount: "120.00", currency: "EUR" }, null, 2) },
  { id: "bank-message-xml", label: "Bank message (ISO 20022 XML)", max: 262144, example: XML_PACS008 },
  { id: "ledger-entry", label: "Ledger entry", max: 65536, example: JSON.stringify({ entryId: "LE-DEMO-1", uetr: "11111111-2222-4333-8444-555555555501", endToEndId: "DEMO-E2E-1", amount: "120.00", currency: "EUR", ts: NOW, side: "DEBIT" }, null, 2) },
];

/** Returns a problem with the text, or null. The server checks everything again. */
export function checkBody(kind: Kind, text: string): string | null {
  if (!text.trim()) return "Paste a message or load the example.";
  if (new TextEncoder().encode(text).length > kind.max) return `The message is bigger than ${kind.max} bytes.`;
  if (kind.id !== "bank-message-xml") {
    try { JSON.parse(text); } catch { return "This is not valid JSON."; }
  } else if (!text.trim().startsWith("<")) return "This does not look like XML.";
  return null;
}

export default function Ingest() {
  const { role } = useSession();
  const nav = useNavigate();
  const [tab, setTab] = useState(0);
  const [text, setText] = useState(KINDS[0].example);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<IngestResult | null>(null);
  const kind = KINDS[tab];

  if (role !== "analyst" && role !== "admin") {
    return <Alert severity="info">This page is not available for your role.</Alert>;
  }

  async function submit() {
    const problem = checkBody(kind, text);
    if (problem) { setError(problem); setResult(null); return; }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await api.ingest(kind.id, text, `ui-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "The message was refused.");
    } finally { setBusy(false); }
  }

  let uetr: string | null = null;
  if (kind.id !== "bank-message-xml") {
    try { uetr = (JSON.parse(text) as { uetr?: string }).uetr ?? null; } catch { uetr = null; }
  }

  return (
    <div>
      <Alert severity="warning" sx={{ mb: 2 }}>
        Sandbox only. Everything you send here is synthetic and goes through the same checks as the real ingest API.
        Outside local mode only the admin role may ingest.
      </Alert>
      <Tabs value={tab} onChange={(_, v: number) => { setTab(v); setText(KINDS[v].example); setError(null); setResult(null); }}
        variant="scrollable" scrollButtons="auto" aria-label="Message type" sx={{ mb: 2 }}>
        {KINDS.map((k) => <Tab key={k.id} label={k.label} />)}
      </Tabs>
      <section className="card" aria-labelledby="ing-title">
        <h2 id="ing-title" className="h2s">{kind.label}</h2>
        <TextField multiline minRows={10} fullWidth value={text} onChange={(e) => setText(e.target.value)}
          label={kind.id === "bank-message-xml" ? "XML message" : "JSON message"}
          inputProps={{ spellCheck: false, style: { fontFamily: "ui-monospace, Menlo, monospace", fontSize: 13 } }} />
        <div className="row" style={{ marginTop: 12 }}>
          <Button variant="contained" disabled={busy} onClick={() => void submit()} sx={{ bgcolor: "#0B1220", color: "#fff", "&:hover": { bgcolor: "#1f2a44" } }}>
            {busy ? "Sending..." : "Send"}
          </Button>
          <Button variant="outlined" color="inherit" onClick={() => setText(kind.example)}>Load example</Button>
        </div>
        <div aria-live="polite" style={{ marginTop: 12 }}>
          {error && <Alert severity="error">{error}</Alert>}
          {result && (
            <Alert severity={result.duplicate ? "info" : "success"}>
              {result.duplicate ? "Already received (duplicate)." : "Stored."} Record <code>{result.id}</code>.
              {uetr && <> <Button size="small" onClick={() => nav(`/app/payments/${encodeURIComponent(uetr)}`)}>Open payment</Button></>}
            </Alert>
          )}
        </div>
      </section>
      <section className="card" aria-labelledby="hook-title">
        <h3 id="hook-title">PayPal sandbox webhook</h3>
        <p className="muted" style={{ margin: 0 }}>
          PayPal posts to <code>/api/ingest/paypal/webhook</code>. The signature is verified on the server against the sandbox
          only; no PayPal secret is ever shown or sent from this page.
        </p>
      </section>
    </div>
  );
}
