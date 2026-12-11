// Mirrors backend/app/decision/scoring.py (starting values). The score is the sum of the points
// of the reason codes, capped at 100; a score at or above the threshold is a HOLD.
export const POINTS: Record<string, { points: number; label: string }> = {
  PATH_1_HOP: { points: 80, label: "Sanctioned entity is 1 hop away" },
  PATH_2_HOPS: { points: 60, label: "Sanctioned entity is 2 hops away" },
  PATH_3_HOPS: { points: 50, label: "Sanctioned entity is 3 hops away" },
  OWNERSHIP_LINK: { points: 10, label: "The path includes an ownership link" },
  NAME_CONFIRMED: { points: 70, label: "Name matches a listed name and the details agree" },
  NAME_UNCONFIRMED: { points: 25, label: "Name is close to a listed name, details do not confirm it" },
  MULE_RING: { points: 15, label: "Payee receives from many senders in 24 hours" },
  LOW_TRUST: { points: 10, label: "Low trust score" },
};
export const HOLD_THRESHOLD = 50; // RISK_THRESHOLD default
export const MAX_SCORE = 100;

export interface Part { code: string; points: number; label: string }

export function scoreParts(codes: string[]): Part[] {
  return codes.map((code) => ({ code, points: POINTS[code]?.points ?? 0, label: POINTS[code]?.label ?? code }));
}

export function scoreTotal(parts: Part[]): number {
  return Math.min(parts.reduce((sum, p) => sum + p.points, 0), MAX_SCORE);
}

export function verdict(total: number): "HOLD" | "AUTO_CLEAR" {
  return total >= HOLD_THRESHOLD ? "HOLD" : "AUTO_CLEAR";
}
