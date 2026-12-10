/** Center Grove confirmation emails always return to the published storefront. */
export const CG_EMAIL_CONFIRMATION_URL =
  "https://centergrove-fanpact-hub.lovable.app/center-grove/welcome";

type AuthErrorLike = { code?: string; message?: string };

export function isCGEmailNotConfirmedError(error: AuthErrorLike | null): boolean {
  return (
    error?.code === "email_not_confirmed" ||
    /email\s+(?:is\s+)?not\s+confirmed/i.test(error?.message ?? "")
  );
}

/** Auth link failures can arrive in either the query string or the URL hash. */
export function hasCGConfirmationLinkError(
  search: Record<string, unknown>,
  hash = "",
): boolean {
  const hashParams = new URLSearchParams(hash.replace(/^#/, ""));
  const value = (key: string) => {
    const queryValue = search[key];
    return typeof queryValue === "string" && queryValue
      ? queryValue
      : hashParams.get(key);
  };

  return Boolean(value("error") || value("error_code") || value("error_description"));
}
