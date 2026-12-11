import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import ReviewActions from "./ReviewActions";

describe("ReviewActions", () => {
  it("shows release and reject to an analyst on a held payment", async () => {
    const onReview = vi.fn();
    render(<ReviewActions role="analyst" status="HELD" busy={false} onReview={onReview} />);
    await userEvent.click(screen.getByRole("button", { name: "Release" }));
    expect(onReview).toHaveBeenCalledWith("release");
    expect(screen.getByRole("button", { name: "Reject" })).toBeInTheDocument();
  });

  it("hides the buttons from an admin", () => {
    render(<ReviewActions role="admin" status="HELD" busy={false} onReview={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Release" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
    expect(screen.getByText(/only analysts/i)).toBeInTheDocument();
  });

  it("shows nothing once the payment is no longer held", () => {
    render(<ReviewActions role="analyst" status="RELEASED" busy={false} onReview={vi.fn()} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});