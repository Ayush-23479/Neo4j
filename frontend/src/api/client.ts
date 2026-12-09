import type { DecisionView, LineageOut, LoginOut, PartyView, QueueItem } from "../types";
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
  lineage(uetr: string): Promise<LineageOut>;
  queue(): Promise<QueueItem[]>;
  review(uetr: string, action: "release" | "reject"): Promise<{ uetr: string; status: string }>;
  party(id: string): Promise<PartyView>;
  verify(): Promise<{ ok: boolean; checked: number; brokenAtId: string | null }>;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiFailure(0, "The backend is not reachable.");
  }
  if (!res.ok) {
    let message = `Request failed (${res.status}).`;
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

const realApi: Api = {
  login: (username, password) => request<LoginOut>("POST", "/auth/login", { username, password }),
  register: (username, password) => request<LoginOut>("POST", "/auth/register", { username, password }),
  lookup: (q) => request<{ uetr: string }>("GET", `/payments/lookup?q=${enc(q)}`),
  screen: (uetr) => request<DecisionView>("POST", `/payments/${enc(uetr)}/screen`),
  lineage: (uetr) => request<LineageOut>("GET", `/payments/${enc(uetr)}/lineage`),
  queue: () => request<QueueItem[]>("GET", "/review/queue"),
  review: (uetr, action) =>
    request<{ uetr: string; status: string }>("POST", `/payments/${enc(uetr)}/review`, { action }),
  party: (id) => request<PartyView>("GET", `/parties/${enc(id)}`),
  verify: () => request<{ ok: boolean; checked: number; brokenAtId: string | null }>("GET", "/decisions/verify"),
};

/** VITE_MOCK=1 runs the whole UI on built-in synthetic data, with no backend. */
export const MOCK_MODE = import.meta.env.VITE_MOCK === "1";
export const api: Api = MOCK_MODE ? mockApi : realApi;