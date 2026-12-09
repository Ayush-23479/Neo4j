import { describe, expect, it } from "vitest";
import { checkForm } from "./Register";

describe("checkForm", () => {
  it("accepts a valid form", () => {
    expect(checkForm("new.user", "long-enough-pw", "long-enough-pw")).toBeNull();
  });
  it.each([
    ["Ab", "long-enough-pw", "long-enough-pw"],
    ["bad name", "long-enough-pw", "long-enough-pw"],
    ["new.user", "short", "short"],
    ["new.user", "long-enough-pw", "different-pw-x"],
    ["new.user", "x".repeat(73), "x".repeat(73)],
    ["longusername", "longusername", "longusername"],
  ])("rejects %s / %s", (u, p, c) => {
    expect(checkForm(u, p, c)).not.toBeNull();
  });
});