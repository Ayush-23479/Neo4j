import type { DecisionView, LineageOut, LoginOut, PartyView, QueueItem } from "./types";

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

export const api = {
  login: (username: string, password: string) => request<LoginOut>("POST", "/auth/login", { username, password }),
  lookup: (q: string) => request<{ uetr: string }>("GET", `/payments/lookup?q=${enc(q)}`),
  screen: (uetr: string) => request<DecisionView>("POST", `/payments/${enc(uetr)}/screen`),
  lineage: (uetr: string) => request<LineageOut>("GET", `/payments/${enc(uetr)}/lineage`),
  queue: () => request<QueueItem[]>("GET", "/review/queue"),
  review: (uetr: string, action: "release" | "reject") =>
    request<{ uetr: string; status: string }>("POST", `/payments/${enc(uetr)}/review`, { action }),
  party: (id: string) => request<PartyView>("GET", `/parties/${enc(id)}`),
  verify: () => request<{ ok: boolean; checked: number; brokenAtId: string | null }>("GET", "/decisions/verify"),
};
