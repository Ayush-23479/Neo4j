export function shortId(id: string): string {
  return id.length > 13 ? `${id.slice(0, 8)}...${id.slice(-4)}` : id;
}

export function formatTime(ts: string | null): string {
  if (!ts) return "unknown";
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? ts : d.toLocaleString();
}

export function money(amount: string | null, currency: string | null): string {
  return amount ? `${amount} ${currency ?? ""}`.trim() : "unknown";
}

export const LOOKUP_RE = /^[A-Za-z0-9._:-]{1,128}$/;
