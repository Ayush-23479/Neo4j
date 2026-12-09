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