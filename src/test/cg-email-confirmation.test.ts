import { describe, expect, it } from "vitest";
import {
  CG_EMAIL_CONFIRMATION_URL,
  hasCGConfirmationLinkError,
  isCGEmailNotConfirmedError,
} from "../lib/cg-email-confirmation";

describe("Center Grove email confirmation", () => {
  it("always returns confirmation emails to the published welcome page", () => {
    expect(CG_EMAIL_CONFIRMATION_URL).toBe(
      "https://centergrove-fanpact-hub.lovable.app/center-grove/welcome",
    );
  });

  it("recognizes an unconfirmed-email sign-in error by code", () => {
    expect(isCGEmailNotConfirmedError({ code: "email_not_confirmed" })).toBe(true);
    expect(isCGEmailNotConfirmedError({ code: "invalid_credentials" })).toBe(false);
  });

  it("recognizes an unconfirmed-email sign-in error by message", () => {
    expect(isCGEmailNotConfirmedError({ message: "Email not confirmed" })).toBe(true);
    expect(isCGEmailNotConfirmedError({ message: "Invalid login credentials" })).toBe(false);
  });

  it("recognizes an expired confirmation link in query parameters", () => {
    expect(
      hasCGConfirmationLinkError({ error: "access_denied", error_code: "otp_expired" }),
    ).toBe(true);
  });

  it("recognizes an expired or used confirmation link in the URL hash", () => {
    expect(
      hasCGConfirmationLinkError(
        {},
        "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired",
      ),
    ).toBe(true);
  });

  it("does not mistake a successful confirmation hash for an error", () => {
    expect(hasCGConfirmationLinkError({}, "#access_token=token&type=signup")).toBe(false);
  });
});
