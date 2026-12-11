import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getRequestUrl } from "@tanstack/react-start/server";
import { driveOrderQuote, parseDriveCart } from "./cg-drive-order";
import type { CGDriveOrderDTO } from "./cg-drive-checkout.server";

export type CGDriveFeeQuote = { subtotal: number; fee: number };

/**
 * The processing fee for the signed-in family's saved list or drive cart,
 * worked out on the server from the catalog's prices.
 */
export const cgDriveFeeQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ source: z.enum(["list", "cart"]) }).parse(d))
  .handler(async ({ data, context }): Promise<CGDriveFeeQuote> => {
    const saved = await context.supabase
      .from("cg_drive_lists")
      .select("items, cart")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (saved.error) throw new Error("We couldn't work out the processing fee. Please try again.");
    const lines = parseDriveCart(data.source === "cart" ? saved.data?.cart : saved.data?.items);
    if (lines.length === 0) return { subtotal: 0, fee: 0 };

    const products = await context.supabase
      .from("cg_drive_products")
      .select("product_id, fanpact_price, active")
      .eq("active", true);
    if (products.error) throw new Error("We couldn't work out the processing fee. Please try again.");
    return driveOrderQuote(lines, products.data);
  });

/** Opens Stripe's hosted test checkout for the signed-in family's drive cart only. */
export const cgCreateDriveCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ url: string }> => {
    const { createDriveCheckout } = await import("./cg-drive-checkout.server");
    const origin = new URL(getRequestUrl()).origin;
    const url = await createDriveCheckout({ supabase: context.supabase, userId: context.userId, origin });
    return { url };
  });

const orderLookup = z.object({ orderId: z.string().uuid() });

/** Reads one of the signed-in family's orders, including its purchase-time item snapshot. */
export const cgGetDriveOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => orderLookup.parse(d))
  .handler(async ({ data, context }): Promise<CGDriveOrderDTO | null> => {
    const { getDriveOrder } = await import("./cg-drive-checkout.server");
    return getDriveOrder(context.supabase, context.userId, data.orderId);
  });

/** Stripe's session id is checked on the server; the success URL by itself never marks an order paid. */
export const cgVerifyDriveCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => orderLookup.extend({ sessionId: z.string().min(3).max(255).regex(/^cs_/) }).parse(d))
  .handler(async ({ data, context }): Promise<CGDriveOrderDTO | null> => {
    const { verifyDriveCheckout } = await import("./cg-drive-checkout.server");
    return verifyDriveCheckout(context.supabase, context.userId, data.orderId, data.sessionId);
  });
