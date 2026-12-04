import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import StatusBadge from "./StatusBadge";

describe("StatusBadge", () => {
  it.each([
    ["HELD", "Held", "red"],
    ["AUTO_CLEARED", "Auto-cleared", "green"],
    ["RELEASED", "Released", "green"],
    ["REJECTED", "Rejected", "orange"],
    [null, "Unknown", "grey"],
  ])("%s shows %s in %s", (status, text, tone) => {
    render(<StatusBadge status={status} />);
    const badge = screen.getByText(text);
    expect(badge).toHaveAttribute("data-tone", tone);
  });
});