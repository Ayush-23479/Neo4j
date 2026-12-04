import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import PathGraph from "./PathGraph";
import { buildElements, describePath } from "./elements";
import { threeHop } from "./fixtures";

describe("PathGraph", () => {
  it("builds one node per step and one edge per link for a 3-hop path", () => {
    const { nodes, edges } = buildElements(threeHop);
    expect(nodes).toHaveLength(5);
    expect(edges).toHaveLength(4);
    expect(edges[0].data.label).toBe("Phone");
  });

  it("leaves out the edges of a hidden link type", () => {
    const { nodes, edges } = buildElements(threeHop, new Set(["REGISTERED_AT"]));
    expect(nodes).toHaveLength(5);
    expect(edges).toHaveLength(2);
  });

  it("describes the path for screen readers", () => {
    expect(describePath(threeHop)).toBe("Evidence path of 3 hops from Payee to Sanctioned Co");
  });

  it("shows a message and no graph when there is no path", () => {
    render(<PathGraph path={null} />);
    expect(screen.getByText(/no path to a sanctioned entity/i)).toBeInTheDocument();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("always offers the path as a list", () => {
    render(<PathGraph path={threeHop} />);
    expect(screen.getByText(/path as a list/i)).toBeInTheDocument();
  });
});