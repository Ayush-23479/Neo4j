import type {
  ChainOut, DecisionView, FindingView, HealthOut, IngestKind, IngestResult, LineageOut, LoginOut,
  NeighborhoodOut, PartyView, PaymentList, QueueItem, StatsOut,
} from "../types";
import { mockApi } from "./mock";

// The token lives in this variable only: not in localStorage, not in a cookie.
let token: string | null = null;
let onUnauthorized: () => void = () => undefined;

export function setToken(value: string | null): void { token = value; }
export function setUnauthorizedHandler(fn: () => void): void { onUnauthorized = fn; }

export class ApiFailure extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface Api {
  login(username: string, password: string): Promise<LoginOut>;
  register(username: string, password: string): Promise<LoginOut>;
  lookup(q: string): Promise<{ uetr: string }>;
  screen(uetr: string): Promise<DecisionView>;
  detect(uetr: string): Promise<FindingView[]>;
  lineage(uetr: string): Promise<LineageOut>;
  queue(): Promise<QueueItem[]>;
  stats(): Promise<StatsOut>;
  payments(opts: { status?: string; limit?: number; offset?: number }): Promise<PaymentList>;
  review(uetr: string, action: "release" | "reject"): Promise<{ uetr: string; status: string }>;
  party(id: string): Promise<PartyView>;
  neighborhood(id: string, hops: number, side?: "payer" | "payee"): Promise<NeighborhoodOut>;
  verify(): Promise<ChainOut>;
  auditVerify(): Promise<ChainOut>;
  health(): Promise<HealthOut>;
  ingest(kind: IngestKind, body: string, key: string): Promise<IngestResult>;
}

interface Extra { headers?: Record<string, string>; raw?: string }

async function request<T>(method: string, path: string, body?: unknown, extra: Extra = {}): Promise<T> {
  const headers: Record<string, string> = { ...(extra.headers ?? {}) };
  let payload: string | undefined;
  if (extra.raw !== undefined) payload = extra.raw;
  else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: payload });
  } catch {
    throw new ApiFailure(0, "The backend is not reachable.");
  }
  if (!res.ok) {
    let message = `Request failed (${res.status}).`;
    if (res.status === 429) message = "Too many requests. Wait a minute and try again.";
    try {
      const data = (await res.json()) as { message?: string };
      if (data.message) message = data.message;
    } catch { /* keep the generic message */ }
    if (res.status === 401 && token) onUnauthorized();
    throw new ApiFailure(res.status, message);
  }
  return (await res.json()) as T;
}

const enc = encodeURIComponent;
// nginx only exposes the ingest API to the UI under /sandbox/ingest (authenticated, rate limited).
const INGEST_BASE = import.meta.env.PROD ? "/sandbox/ingest" : "/ingest";

const realApi: Api = {
  login: (username, password) => request<LoginOut>("POST", "/auth/login", { username, password }),
  register: (username, password) => request<LoginOut>("POST", "/auth/register", { username, password }),
  lookup: (q) => request<{ uetr: string }>("GET", `/payments/lookup?q=${enc(q)}`),
  screen: (uetr) => request<DecisionView>("POST", `/payments/${enc(uetr)}/screen`),
  detect: (uetr) => request<FindingView[]>("POST", `/payments/${enc(uetr)}/detect`),
  lineage: (uetr) => request<LineageOut>("GET", `/payments/${enc(uetr)}/lineage`),
  queue: () => request<QueueItem[]>("GET", "/review/queue"),
  stats: () => request<StatsOut>("GET", "/stats"),
  payments: ({ status, limit = 25, offset = 0 }) => {
    const q = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (status) q.set("status", status);
    return request<PaymentList>("GET", `/payments?${q.toString()}`);
  },
  review: (uetr, action) =>
    request<{ uetr: string; status: string }>("POST", `/payments/${enc(uetr)}/review`, { action }),
  party: (id) => request<PartyView>("GET", `/parties/${enc(id)}`),
  neighborhood: (id, hops, side = "payer") =>
    request<NeighborhoodOut>("GET", `/graph/neighborhood?id=${enc(id)}&hops=${hops}&side=${side}`),
  verify: () => request<ChainOut>("GET", "/decisions/verify"),
  auditVerify: () => request<ChainOut>("GET", "/audit/verify"),
  health: () => request<HealthOut>("GET", "/health"),
  ingest: (kind, body, key) =>
    request<IngestResult>("POST", `${INGEST_BASE}/${kind}`, undefined, {
      raw: body,
      headers: {
        "Content-Type": kind === "bank-message-xml" ? "application/xml" : "application/json",
        "Idempotency-Key": key,
      },
    }),
};

/** VITE_MOCK=1 runs the whole UI on built-in synthetic data, with no backend. */
export const MOCK_MODE = import.meta.env.VITE_MOCK === "1";
export const api: Api = MOCK_MODE ? mockApi : realApi;
