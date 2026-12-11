// Response shapes of the backend (see backend/app/api/models.py).
export type Role = "analyst" | "admin" | "viewer";

export interface LoginOut { token: string; role: Role; expiresIn: number }
export interface GraphNode { id: string; label: string; kind: string; partyId: string | null }
export interface GraphLink { source: string; target: string; type: string }
export interface PathView { hops: number; nodes: GraphNode[]; links: GraphLink[]; sanctionedName: string | null }
export interface DecisionView {
  id: string;
  outcome: "AUTO_CLEAR" | "HOLD";
  score: number;
  reasonCodes: string[];
  paths: PathView[];
  hopsToSanctioned: number | null;
  explanation: string;
  ts: string;
  hash: string;
  prevHash: string;
}
export interface TimelineEvent { ts: string; source: string; label: string; recordId: string; lowConfidence: boolean }
export interface FindingView { id: string; kind: string; detail: string; createdAt: string | null }
export interface PaymentSummary {
  uetr: string;
  amount: string | null;
  currency: string | null;
  status: string | null;
  payerName: string | null;
  payerCity: string | null;
  createdAt: string | null;
}
export interface LineageOut { payment: PaymentSummary; timeline: TimelineEvent[]; findings: FindingView[]; decision: DecisionView | null }
export interface QueueItem { uetr: string; amount: string | null; currency: string | null; createdAt: string | null; explanation: string | null }
export interface PartyView { id: string; name: string; kind: string; dobYear: number | null; country: string | null; city: string | null; trustScore: number | null; phones: string[] }

export interface StatsOut { held: number; autoCleared: number; released: number; rejected: number; pending: number; total: number }
export interface PaymentListItem { uetr: string; amount: string | null; currency: string | null; status: string | null; createdAt: string | null }
export interface PaymentList { items: PaymentListItem[]; nextOffset: number | null }
export interface HealthOut { status: string; graph: string }
export interface ChainOut { ok: boolean; checked: number; brokenAtId: string | null }
export interface IngestResult { id: string; created: boolean; duplicate: boolean }
export type IngestKind = "payment" | "ledger-entry" | "paypal-event" | "bank-message" | "bank-message-xml";

export interface NeighborNode { id: string; label: string; kind: string; partyId: string | null; hops: number }
export interface NeighborEdge { source: string; target: string; type: string; onSanctionedPath: boolean }
export interface NeighborhoodOut { rootId: string; hops: number; nodes: NeighborNode[]; edges: NeighborEdge[]; truncated: boolean }
