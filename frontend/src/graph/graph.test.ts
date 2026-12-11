import { describe, expect, it } from "vitest";
import { mockApi } from "../api/mock";
import { buildExplorerElements, describeNeighborhood, visibleGraph } from "./neighborhoodElements";

describe("graph explorer data", () => {
  it("returns a smaller graph for one hop than for three", async () => {
    const one = await mockApi.neighborhood("P-HA-001", 1);
    const three = await mockApi.neighborhood("P-HA-001", 3);
    expect(one.nodes.length).toBeLessThan(three.nodes.length);
    expect(three.nodes.some((n) => n.kind === "SanctionedEntity")).toBe(true);
    expect(three.edges.some((e) => e.onSanctionedPath)).toBe(true);
  });

  it("hiding a link type also drops what can only be reached through it", async () => {
    const data = await mockApi.neighborhood("P-HA-001", 3);
    const all = visibleGraph(data);
    const noOwns = visibleGraph(data, new Set(["OWNS"]));
    expect(noOwns.nodes.length).toBeLessThan(all.nodes.length);
    expect(noOwns.nodes.some((n) => n.kind === "SanctionedEntity")).toBe(false);
    expect(noOwns.nodes.some((n) => n.id === data.rootId)).toBe(true);
  });

  it("only keeps the asked link types (mule ring view)", async () => {
    const data = await mockApi.neighborhood("x", 1, "payee");
    const v = visibleGraph(data, new Set(), new Set(["SENT_FUNDS_TO"]));
    expect(v.edges.every((e) => e.type === "SENT_FUNDS_TO")).toBe(true);
    expect(v.edges.length).toBe(6);
  });

  it("marks the root and red links in the elements", async () => {
    const data = await mockApi.neighborhood("P-HA-001", 3);
    const el = buildExplorerElements(data);
    expect(el.nodes.filter((n) => n.data.isRoot)).toHaveLength(1);
    expect(el.edges.some((e) => e.data.red)).toBe(true);
    expect(describeNeighborhood(data)).toMatch(/path to a sanctioned entity/);
  });
});
