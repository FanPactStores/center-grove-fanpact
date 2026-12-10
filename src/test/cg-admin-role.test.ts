import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { cgAdminRoleQuery } from "../lib/cg-admin-role";

describe("Center Grove admin role check", () => {
  it("asks again on every check, so a role granted after an earlier 'not admin' answer shows up", async () => {
    const client = new QueryClient();
    let admin = false;
    const fetchRole = vi.fn(async () => admin);

    expect(await client.fetchQuery(cgAdminRoleQuery("mike", fetchRole))).toBe(false);
    admin = true;
    expect(await client.fetchQuery(cgAdminRoleQuery("mike", fetchRole))).toBe(true);
    expect(fetchRole).toHaveBeenCalledTimes(2);
  });

  it("never reuses one account's answer for another account", async () => {
    const client = new QueryClient();
    const fetchRole = vi.fn(async (userId: string) => userId === "admin-user");

    expect(await client.fetchQuery(cgAdminRoleQuery("admin-user", fetchRole))).toBe(true);
    expect(await client.fetchQuery(cgAdminRoleQuery("guardian", fetchRole))).toBe(false);
    expect(fetchRole).toHaveBeenCalledWith("guardian");
  });

  it("treats a failed check as an error, not as 'not admin'", async () => {
    const client = new QueryClient();
    const fetchRole = vi.fn(async (): Promise<boolean> => {
      throw new Error("network");
    });

    await expect(
      client.fetchQuery({ ...cgAdminRoleQuery("mike", fetchRole), retry: false }),
    ).rejects.toThrow("network");
  });
});
