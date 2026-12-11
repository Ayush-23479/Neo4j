import seedRaw from "../../../data/seed/expected.json?raw";
import { describe, expect, it } from "vitest";
import { SAMPLE, buildChain, firstBroken, tamper } from "./chainDemo";
import { SCENARIOS } from "./scenarios";
import { HOLD_THRESHOLD, scoreParts, scoreTotal, verdict } from "./scoring";

describe("score breakdown", () => {
  it("adds the points of the reason codes", () => {
    const parts = scoreParts(["PATH_3_HOPS", "NAME_UNCONFIRMED"]);
    expect(parts.map((p) => p.points)).toEqual([50, 25]);
    expect(scoreTotal(parts)).toBe(75);
  });
  it("caps at 100 and knows the hold line", () => {
    expect(scoreTotal(scoreParts(["PATH_1_HOP", "NAME_CONFIRMED"]))).toBe(100);
    expect(verdict(HOLD_THRESHOLD)).toBe("HOLD");
    expect(verdict(HOLD_THRESHOLD - 1)).toBe("AUTO_CLEAR");
    expect(scoreTotal([])).toBe(0);
  });
  it("gives an unknown code zero points instead of crashing", () => {
    expect(scoreParts(["NEW_CODE"])[0].points).toBe(0);
  });
});

describe("hash chain model", () => {
  it("verifies an untouched chain", () => {
    expect(firstBroken(buildChain(SAMPLE))).toBe(-1);
  });
  it("finds the first edited block", () => {
    const chain = tamper(buildChain(SAMPLE), 2);
    expect(firstBroken(chain)).toBe(2);
  });
  it("is deterministic", () => {
    expect(buildChain(SAMPLE)).toEqual(buildChain(SAMPLE));
  });
});

describe("demo scenarios", () => {
  it("match the seeded cases and their outcomes", () => {
    const seed = JSON.parse(seedRaw) as {
      cases: { caseId: string; paymentUetr: string; expectedOutcome: string }[];
    };
    for (const c of seed.cases) {
      const s = SCENARIOS.find((x) => x.id === c.caseId);
      expect(s, c.caseId).toBeDefined();
      expect(s?.uetr).toBe(c.paymentUetr);
      expect(s?.expected).toBe(c.expectedOutcome);
    }
    expect(new Set(SCENARIOS.map((s) => s.uetr)).size).toBe(SCENARIOS.length);
  });
});
