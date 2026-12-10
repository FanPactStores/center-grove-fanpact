import { describe, expect, it } from "vitest";
import { matchRoster, type RosterRow } from "../lib/cg-account-shared";

// The seeded test roster. Casey Nobody is intentionally not in it.
const ROSTER: RosterRow[] = [
  { guardian_email: "mikemcmillan2182+guardian1@gmail.com", child_first_name: "Alex", child_last_name: "Testerson" },
  { guardian_email: "mikemcmillan2182+guardian1@gmail.com", child_first_name: "Jordan", child_last_name: "Testerson" },
  { guardian_email: "mikemcmillan2182+guardian2@gmail.com", child_first_name: "Riley", child_last_name: "Sample" },
];
const G1 = "mikemcmillan2182+guardian1@gmail.com";
const G2 = "mikemcmillan2182+guardian2@gmail.com";

describe("Center Grove roster matching", () => {
  it("verifies when the email and the name both match", () => {
    expect(matchRoster(ROSTER, G1, "Alex", "Testerson")).toBe("verified");
    expect(matchRoster(ROSTER, G1, "Jordan", "Testerson")).toBe("verified");
    expect(matchRoster(ROSTER, G2, "Riley", "Sample")).toBe("verified");
  });

  it("is pending when the name is on the roster under a different email", () => {
    expect(matchRoster(ROSTER, G2, "Alex", "Testerson")).toBe("pending");
    expect(matchRoster(ROSTER, G1, "Riley", "Sample")).toBe("pending");
  });

  it("finds nothing for a child who is not on the roster", () => {
    expect(matchRoster(ROSTER, G1, "Casey", "Nobody")).toBe("none");
    expect(matchRoster(ROSTER, G1, "Alex", "Sample")).toBe("none");
  });

  it("ignores case and extra spaces in names", () => {
    expect(matchRoster(ROSTER, G1, "  aLEX ", " TESTERSON  ")).toBe("verified");
  });

  it("treats email addresses case-insensitively", () => {
    expect(matchRoster(ROSTER, "MikeMcMillan2182+Guardian1@Gmail.com", "Alex", "Testerson")).toBe("verified");
  });

  it("keeps the +tag as part of the address", () => {
    expect(matchRoster(ROSTER, "mikemcmillan2182@gmail.com", "Alex", "Testerson")).toBe("pending");
  });
});
