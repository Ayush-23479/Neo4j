import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import PathList from "./PathList";
import { threeHop } from "../graph/fixtures";

describe("PathList", () => {
  it("renders the nodes in path order with the link between them", () => {
    render(<PathList path={threeHop} />);
    const items = screen.getAllByRole("listitem").map((li) => li.textContent ?? "");
    expect(items).toHaveLength(threeHop.nodes.length);
    expect(items[0]).toContain("Payee");
    expect(items[0]).toContain("via Phone");
    expect(items[items.length - 1]).toContain("Sanctioned Co");
    expect(items[items.length - 1]).not.toContain("via");
  });
});