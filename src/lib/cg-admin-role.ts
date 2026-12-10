import { queryOptions } from "@tanstack/react-query";

/**
 * "Is this account a Center Grove program admin?" — asked fresh every time.
 * The answer is kept per account and never reused from an earlier sign-in or
 * page visit, and a failed check is an error, never a "not admin" answer.
 * Display only: the server functions check the role again themselves.
 */
export function cgAdminRoleQuery(userId: string, fetchRole: (userId: string) => Promise<boolean>) {
  return queryOptions({
    queryKey: ["cg", "admin-role", userId],
    queryFn: () => fetchRole(userId),
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
  });
}
