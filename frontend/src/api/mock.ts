import type { Api } from "./client";
import type { DecisionView, FindingView, LineageOut, PaymentListItem, QueueItem, Role } from "../types";
import { SCENARIOS } from "../lib/scenarios";

// Synthetic data only. Same shapes as the backend (backend/app/api/models.py).
export const MOCK_HIDDEN = "c60fb252-4df7-42ae-a267-e12b65e5f13f";
export const MOCK_CLEAR = "4a8abb17-309a-483a-8c9e-a060f66c7331";

const hiddenDecision: DecisionView = {
  id: `DEC-${MOCK_HIDDEN}`,
  outcome: "HOLD",
  score: 50,
  reasonCodes: ["PATH_3_HOPS"],
  hopsToSanctioned: 3,
  explanation:
    "Held: the payee reaches a sanctioned entity in 3 hops. The payee shares a phone with Orchid Trading, " +
    "which is owned by Vale Holdings, which is registered at an address used by Northwind Export (sanctioned).",
  ts: "2026-11-20T10:00:04Z",
  hash: "a1f3c0de".repeat(8),
  prevHash: "0".repeat(64),
  paths: [
    {
      hops: 3,
      sanctionedName: "Northwind Export",
      nodes: [
        { id: "P-HID", label: "Mira Dovan", kind: "Person", partyId: "P-HID" },
        { id: "PH-1", label: "Phone ***42", kind: "Phone", partyId: null },
        { id: "C-ORC", label: "Orchid Trading", kind: "Company", partyId: "C-ORC" },
        { id: "A-1", label: "Address (hidden)", kind: "Address", partyId: null },
        { id: "S-NW", label: "Northwind Export", kind: "SanctionedEntity", partyId: null },
      ],
      links: [
        { source: "P-HID", target: "PH-1", type: "SHARES_PHONE" },
        { source: "PH-1", target: "C-ORC", type: "SHARES_PHONE" },
        { source: "C-ORC", target: "A-1", type: "REGISTERED_AT" },
        { source: "A-1", target: "S-NW", type: "REGISTERED_AT" },
      ],
    },
  ],
};

const clearDecision: DecisionView = {
  id: `DEC-${MOCK_CLEAR}`,
  outcome: "AUTO_CLEAR",
  score: 25,
  reasonCodes: ["NAME_UNCONFIRMED"],
  hopsToSanctioned: null,
  explanation: "Cleared: the name is close to a listed name, but the birth year and country differ. 0 hops to a sanctioned entity.",
  ts: "2026-11-20T10:05:02Z",
  hash: "b7e2aa01".repeat(8),
  prevHash: hiddenDecision.hash,
  paths: [],
};

const state: Record<string, LineageOut> = {
  [MOCK_HIDDEN]: {
    payment: {
      uetr: MOCK_HIDDEN, amount: "9400.00", currency: "USD", status: "HELD",
      payerName: "Sam Reyes", payerCity: "Lisbon", createdAt: "2026-11-20T10:00:00Z",
    },
    timeline: [
      { ts: "2026-11-20T10:00:03Z", source: "bank", label: "Bank message received", recordId: "BM-1", lowConfidence: false },
      { ts: "2026-11-20T10:00:00Z", source: "paypal", label: "PayPal sandbox payment created", recordId: "PP-1", lowConfidence: false },
      { ts: "2026-11-20T10:00:01Z", source: "ledger", label: "Ledger entry booked", recordId: "LE-1", lowConfidence: true },
    ],
    findings: [],
    decision: hiddenDecision,
  },
  [MOCK_CLEAR]: {
    payment: {
      uetr: MOCK_CLEAR, amount: "120.00", currency: "EUR", status: "AUTO_CLEARED",
      payerName: "Jo Marsh", payerCity: "Porto", createdAt: "2026-11-20T10:05:00Z",
    },
    timeline: [
      { ts: "2026-11-20T10:05:00Z", source: "paypal", label: "PayPal sandbox payment created", recordId: "PP-2", lowConfidence: false },
    ],
    findings: [],
    decision: clearDecision,
  },
};

const NOW = "2026-11-20T10:00:00Z";

// The other planted cases, in the same shapes. Synthetic data only.
for (const sc of SCENARIOS) {
  if (state[sc.uetr]) continue;
  const held = sc.expected === "HELD";
  const base = held ? hiddenDecision : clearDecision;
  const decision: DecisionView = {
    ...base,
    id: `DEC-${sc.uetr}`,
    explanation: held
      ? `Held: ${sc.story}`
      : `Cleared: ${sc.story} ${sc.hops === 0 ? "0 hops to a sanctioned entity." : ""}`.trim(),
    reasonCodes: held ? ["PATH_3_HOPS"] : sc.signal ? [sc.signal] : [],
    score: held ? 50 : sc.signal ? 15 : 0,
    paths: held ? base.paths : [],
    hopsToSanctioned: held ? 3 : null,
  };
  state[sc.uetr] = {
    payment: {
      uetr: sc.uetr, amount: "250.00", currency: "EUR", status: held ? "HELD" : "AUTO_CLEARED",
      payerName: "Synthetic payer", payerCity: "Lisbon", createdAt: NOW,
    },
    timeline: [
      { ts: "2026-11-20T10:00:00Z", source: "paypal", label: "PayPal sandbox payment created", recordId: `PP-${sc.id}`, lowConfidence: false },
    ],
    findings: sc.findings.map((kind) => ({ id: `FND-${kind}-${sc.uetr}`, kind, detail: sc.story, createdAt: NOW })),
    decision,
  };
}

const delay = () => new Promise((r) => setTimeout(r, 120));

function need(uetr: string): LineageOut {
  const found = state[uetr];
  if (!found) throw new Error("Payment not found.");
  return found;
}

let role: Role | null = null;
const registered = new Map<string, string>(); // mock accounts live in memory only

function listAll(): PaymentListItem[] {
  const own: PaymentListItem[] = Object.values(state).map((l) => ({
    uetr: l.payment.uetr, amount: l.payment.amount, currency: l.payment.currency,
    status: l.payment.status, createdAt: l.payment.createdAt,
  }));
  return own.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

export const mockApi: Api = {
  async login(username, password) {
    await delay();
    const name = username.trim().toLowerCase();
    if ((name === "analyst" || name === "admin") && password === `${name}-demo`) {
      role = name;
      return { token: "mock-token", role: name, expiresIn: 900 };
    }
    if (registered.get(name) === password) {
      role = "viewer";
      return { token: "mock-token", role: "viewer", expiresIn: 900 };
    }
    throw new Error("Wrong username or password.");
  },
  async register(username, password) {
    await delay();
    const name = username.trim().toLowerCase();
    if (name === "analyst" || name === "admin" || registered.has(name)) {
      throw new Error("That username is not available.");
    }
    registered.set(name, password);
    role = "viewer";
    return { token: "mock-token", role: "viewer", expiresIn: 900 };
  },
  async lookup(q) {
    await delay();
    const key = q.trim().toLowerCase();
    if (key === "hidden") return { uetr: MOCK_HIDDEN };
    if (key === "clear") return { uetr: MOCK_CLEAR };
    const hit = SCENARIOS.find((s) => s.uetr === key || s.id.toLowerCase() === key) ?? null;
    if (hit) return { uetr: hit.uetr };
    if (state[q.trim()]) return { uetr: q.trim() };
    throw new Error("No payment found for that id.");
  },
  async screen(uetr) {
    await delay();
    return need(uetr).decision as DecisionView;
  },
  async detect(uetr) {
    await delay();
    if (role !== "analyst") throw new Error("Your role may not do this.");
    return structuredClone(need(uetr).findings) as FindingView[];
  },
  async lineage(uetr) {
    await delay();
    return structuredClone(need(uetr));
  },
  async queue(): Promise<QueueItem[]> {
    await delay();
    return Object.values(state)
      .filter((l) => l.payment.status === "HELD")
      .map((l) => ({
        uetr: l.payment.uetr, amount: l.payment.amount, currency: l.payment.currency,
        createdAt: l.payment.createdAt, explanation: l.decision?.explanation ?? null,
      }));
  },
  async stats() {
    await delay();
    const all = listAll();
    const n = (s: string) => all.filter((p) => p.status === s).length;
    return {
      held: n("HELD"), autoCleared: n("AUTO_CLEARED"), released: n("RELEASED"),
      rejected: n("REJECTED"), pending: n("PENDING"), total: all.length,
    };
  },
  async payments({ status, limit = 25, offset = 0 }) {
    await delay();
    const all = listAll().filter((p) => !status || p.status === status);
    return { items: all.slice(offset, offset + limit), nextOffset: all.length > offset + limit ? offset + limit : null };
  },
  async review(uetr, action) {
    await delay();
    if (role !== "analyst") throw new Error("Only analysts can release or reject.");
    const item = need(uetr);
    if (item.payment.status !== "HELD") throw new Error("This payment is not held.");
    item.payment.status = action === "release" ? "RELEASED" : "REJECTED";
    return { uetr, status: item.payment.status };
  },
  async party(id) {
    await delay();
    return { id, name: "Synthetic party", kind: "Person", dobYear: 1980, country: "PT", city: "Lisbon", trustScore: 420, phones: ["***42"] };
  },
  async verify() {
    await delay();
    return { ok: true, checked: Object.keys(state).length, brokenAtId: null };
  },
  async auditVerify() {
    await delay();
    return { ok: true, checked: 0, brokenAtId: null };
  },
  async health() {
    await delay();
    return { status: "ok", graph: "ok" };
  },
  async ingest(kind, body, key) {
    await delay();
    if (role !== "analyst" && role !== "admin") throw new Error("Your role may not do this.");
    if (kind !== "bank-message-xml") {
      try { JSON.parse(body); } catch { throw new Error("The body is not valid JSON."); }
    }
    if (kind === "payment") {
      const p = JSON.parse(body) as { uetr?: string; amount?: string | number; currency?: string };
      if (p.uetr && !state[p.uetr]) {
        state[p.uetr] = {
          payment: {
            uetr: p.uetr, amount: String(p.amount ?? ""), currency: p.currency ?? null, status: "PENDING",
            payerName: null, payerCity: null, createdAt: new Date().toISOString(),
          },
          timeline: [], findings: [], decision: null,
        };
      }
    }
    return { id: key, created: true, duplicate: false };
  },
};
