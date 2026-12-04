import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Timeline, { sortEvents } from "./Timeline";
import type { TimelineEvent } from "../types";

const ev = (recordId: string, ts: string, label: string): TimelineEvent => (
  { ts, source: "x", label, recordId, lowConfidence: false }
);
const unsorted = [
  ev("3", "2026-11-20T10:00:03Z", "third"),
  ev("1", "2026-11-20T10:00:01Z", "first"),
  ev("2", "2026-11-20T10:00:02Z", "second"),
];

describe("Timeline", () => {
  it("sorts events oldest first", () => {
    expect(sortEvents(unsorted).map((e) => e.label)).toEqual(["first", "second", "third"]);
    expect(unsorted[0].label).toBe("third"); // the input is not changed
  });

  it("renders the events in that order", () => {
    render(<Timeline events={unsorted} />);
    const items = screen.getAllByRole("listitem").map((li) => li.textContent ?? "");
    expect(items[0]).toContain("first");
    expect(items[2]).toContain("third");
  });

  it("says so when there are no records", () => {
    render(<Timeline events={[]} />);
    expect(screen.getByText(/no records yet/i)).toBeInTheDocument();
  });
});