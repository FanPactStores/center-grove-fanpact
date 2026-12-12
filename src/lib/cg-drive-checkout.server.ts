// Server-only Pantry Drive checkout. Every price and contribution is rebuilt
// from the catalog and the family's own designation before Stripe is called.
import { CG_CHOOSE_FIRST_MESSAGE, checkoutGate } from "./cg-checkout";
import { loadStoreSettings } from "./cg-child-change.server";
import { centralDate } from "./cg-summer";
import { driveOrdering } from "./cg-drive-phase";
import { readDriveStatus } from "./cg-drive-phase.server";
import Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import type { CGDesignationType } from "./cg-account-shared";
import { loadProgramRows } from "./cg-account.server";
import { driveCgefShare, driveDesigneeSnapshot, driveSchoolShare, type CGDriveSnapshot, type CGSnapshotChild } from "./cg-schools";
import { supportedSnapshotChild } from "./cg-students.server";
import { isGuardianOf } from "./cg-guardians.server";
import { driveTotals, CG_DRIVE_MINIMUM } from "./cg-drive-list";
import {
  driveCartAsItems,
  driveOrderQuote,
  driveReceiptFromStripe,
  parseDriveCart,
  type CGDriveCartLine,
} from "./cg-drive-order";
import type { CGDriveCatalogProduct } from "./cg-drive-products";

const QUARTER = "2027-Q1";
const PHYSICAL_GOODS_TAX_CODE = "txcd_99999999";
const NONTAXABLE_TAX_CODE = "txcd_00000000";
const cents = (amount: number) => Math.round(amount * 100);

type Client = SupabaseClient<Database>;
type CheckoutInput = { supabase: Client; userId: string; origin: string };

export type CGDriveOrderItemDTO = {
  id: string;
  productId: string;
  brand: string;
  productName: string;
  unitSize: string;
  driveSection: string;
  imageUrl: string | null;
  qty: number;
  unitPrice: number;
  lineSubtotal: number;
  contributionTotal: number;
};

export type CGDriveOrderStatus = "pending" | "paid" | "ready_for_pickup" | "picked_up" | "cancelled";

export type CGDriveOrderDTO = {
  id: string;
  orderNumber: string;
  status: CGDriveOrderStatus;
  orderType: "drive";
  driveQuarter: string;
  designeeType: CGDesignationType;
  designeeName: string;
  childFirstName: string | null;
  childTeamName: string | null;
  subtotal: number;
  tax: number;
  fee: number;
  total: number;
  contributionTotal: number;
  childContribution: number;
  teamContribution: number;
  designeeContribution: number;
  createdAt: string;
  items: CGDriveOrderItemDTO[];
};

function stripeClient(): Stripe {
  const key = process.env["STRIPE_SECRET_KEY"];
  if (!key) throw new Error("Stripe isn't connected yet. Please try again later.");
  // This drive is deliberately test-only. Never create a live checkout, even if the key changes.
  if (!key.includes("_test_")) throw new Error("Pantry Drive checkout is available in Stripe test mode only.");
  return new Stripe(key);
}

function userMessage(error: unknown, fallback: string): Error {
  // Stripe's detailed response can be useful for a missing restricted-key permission,
  // but never include credentials or request headers in logs.
  const detail = error instanceof Stripe.errors.StripeError ? error.message : "";
  console.error(`[cg-drive-checkout] ${detail || fallback}`);
  return new Error(detail ? `Stripe couldn't create the checkout: ${detail}` : fallback);
}

type Snapshot = CGDriveSnapshot & { teamStripeAccountId: string | null };

async function teamPayoutAccount(programSlug: string, teamSlug: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin.from("cg_teams")
    .select("stripe_account_id").eq("program_slug", programSlug).eq("slug", teamSlug).maybeSingle();
  if (error) throw new Error("We couldn't confirm the team's contribution details. Please try again.");
  return data?.stripe_account_id ?? null;
}

/** Reads the family's saved choice; who gets what is decided by driveDesigneeSnapshot (cg-schools.ts). */
async function designationSnapshot(supabase: Client, userId: string): Promise<Snapshot> {
  const { data: designation, error } = await supabase
    .from("cg_designations")
    .select("type, target_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error("We couldn't confirm your designation. Please try again.");

  let child: CGSnapshotChild | null = null;
  if (designation?.type === "child" && designation.target_id) {
    // The family's own child: this account is the payout guardian or an additional guardian.
    const own = await isGuardianOf(userId, designation.target_id);
    const found = own
      ? await supabase
          .from("cg_children")
          .select("id, first_name, last_name, status, school_slug, share_activity_slug, recheck_requested_at, summer_league_slug, summer_team_slug, summer_until")
          .eq("id", designation.target_id)
          .maybeSingle()
      : { data: null, error: null };
    if (found.error) throw new Error("We couldn't confirm your child's designation. Please try again.");
    // Not this family's own child: a student this account supports, re-checked right now.
    child = found.data
      ? // A child under recheck earns nothing new until the school resolves it.
        { ...found.data, recheck: found.data.recheck_requested_at !== null }
      : await supportedSnapshotChild(userId, designation.target_id);
  }
  const [rows, settings] = await Promise.all([loadProgramRows(), loadStoreSettings()]);
  // The share target is fixed at purchase time: a summer order credits the league, a school-year order the school.
  const snapshot = driveDesigneeSnapshot({
    designation: designation ?? null,
    child,
    ...rows,
    summer: { today: centralDate(Date.now()), settings },
  });
  const payoutTeam =
    snapshot.leagueTeam ??
    (snapshot.childLeague?.teamSlug
      ? { programSlug: snapshot.childLeague.programSlug, teamSlug: snapshot.childLeague.teamSlug }
      : null);
  return {
    ...snapshot,
    // Schools are paid by ACH or check; only a league team designated directly has a payout account.
    teamStripeAccountId: payoutTeam ? await teamPayoutAccount(payoutTeam.programSlug, payoutTeam.teamSlug) : null,
  };
}

async function ensureStripePrice({
  stripe,
  priceKey,
  name,
  amountCents,
  taxCode,
  productId,
}: {
  stripe: Stripe;
  priceKey: string;
  name: string;
  amountCents: number;
  taxCode: string;
  productId?: string;
}): Promise<string> {
  const cached = await supabaseAdmin
    .from("cg_drive_stripe_prices")
    .select("stripe_price_id")
    .eq("price_key", priceKey)
    .maybeSingle();
  if (cached.error) throw new Error("We couldn't prepare the Stripe prices. Please try again.");
  if (cached.data) return cached.data.stripe_price_id;

  const product = await stripe.products.create({
    name: name.slice(0, 240),
    tax_code: taxCode,
    metadata: { source: "center-grove-pantry-drive", ...(productId ? { product_id: productId } : {}) },
  });
  const price = await stripe.prices.create({
    product: product.id,
    currency: "usd",
    tax_behavior: "exclusive",
    unit_amount: amountCents,
    metadata: { source: "center-grove-pantry-drive", price_key: priceKey.slice(0, 450) },
  });
  const inserted = await supabaseAdmin.from("cg_drive_stripe_prices").insert({
    price_key: priceKey,
    stripe_product_id: product.id,
    stripe_price_id: price.id,
  });
  if (inserted.error) {
    // Another simultaneous checkout may have cached the same immutable price.
    const existing = await supabaseAdmin
      .from("cg_drive_stripe_prices")
      .select("stripe_price_id")
      .eq("price_key", priceKey)
      .maybeSingle();
    if (existing.data) return existing.data.stripe_price_id;
    throw new Error("We couldn't save the Stripe price. Please try again.");
  }
  return price.id;
}

/** Creates the order snapshot first, then a test-mode Stripe Checkout session for it alone. */
export async function createDriveCheckout({ supabase, userId, origin }: CheckoutInput): Promise<string> {
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user?.email) throw new Error("Please sign in again before checkout.");

  // Ordering is only possible while the drive is open (the admin demo phase counts); nothing is created otherwise.
  const status = await readDriveStatus();
  const ordering = driveOrdering(status?.drive ?? null, Date.now());
  if (!ordering.canOrder) throw new Error(ordering.message ?? "The Pantry Drive is closed.");

  // Choose once: an account that never chose who it supports is sent to "Who are you supporting?" first.
  const flag = await supabase.from("cg_account_flags").select("user_id").eq("user_id", userId).maybeSingle();
  if (flag.error) throw new Error("We couldn't confirm your designation. Please try again.");
  if (checkoutGate({ signedIn: true, chosen: flag.data !== null, cart: "drive-cart" }).step !== "checkout") {
    throw new Error(CG_CHOOSE_FIRST_MESSAGE);
  }

  const saved = await supabase.from("cg_drive_lists").select("cart").eq("user_id", userId).maybeSingle();
  if (saved.error) throw new Error("We couldn't load your Pantry Drive cart. Please try again.");
  const lines = parseDriveCart(saved.data?.cart);
  if (lines.length === 0) throw new Error("Your Pantry Drive cart is empty.");

  const productsResult = await supabase
    .from("cg_drive_products")
    .select("*")
    .in("product_id", lines.map((line) => line.product_id))
    .eq("active", true);
  if (productsResult.error) throw new Error("We couldn't check the current catalog prices. Please try again.");
  const products = productsResult.data.map((row) => ({
    ...row,
    best_value_rank: row.best_value_rank ?? 0,
    rec_qty: row.rec_qty ?? 0,
    retail_price: row.retail_price ?? 0,
    savings_per_unit: row.savings_per_unit ?? 0,
    units_per_case: row.units_per_case ?? 1,
    case_price: row.case_price ?? 0,
  })) as CGDriveCatalogProduct[];
  if (products.length !== lines.length) {
    throw new Error("Your cart changed because an item is no longer offered. Please review it before checkout.");
  }

  const quote = driveOrderQuote(lines, products);
  if (quote.subtotal < CG_DRIVE_MINIMUM) {
    throw new Error(`Pantry Drive orders have a $${CG_DRIVE_MINIMUM} minimum.`);
  }
  const snapshot = await designationSnapshot(supabase, userId);
  const totals = driveTotals(driveCartAsItems(lines), products, snapshot.designation);
  const contributionTotal =
    (cents(totals.toChild) + cents(totals.toTeam) + cents(totals.toDesignee)) / 100;

  const orderInsert = await supabaseAdmin
    .from("cg_drive_orders")
    .insert({
      user_id: userId,
      customer_email: auth.user.email,
      status: "pending",
      order_type: "drive",
      drive_quarter: QUARTER,
      designee_type: snapshot.designation,
      designee_id: snapshot.designeeId,
      designee_name: snapshot.designeeName,
      child_id: snapshot.childId,
      child_first_name: snapshot.childFirstName,
      // child_team_name keeps its old meaning for display: where the 20% goes.
      child_team_name: snapshot.childShareName,
      // Set only when the child's 20% is credited to a summer league.
      child_program_slug: snapshot.childLeague?.programSlug ?? null,
      child_team_slug: snapshot.childLeague?.teamSlug ?? null,
      team_stripe_account_id: snapshot.teamStripeAccountId,
      school_slug: snapshot.school?.slug ?? null,
      school_name: snapshot.school?.name ?? null,
      school_payee_name: snapshot.school?.payeeName ?? null,
      school_activity_slug: snapshot.school?.activitySlug ?? null,
      school_activity_name: snapshot.school?.activityName ?? null,
      school_contribution: driveSchoolShare(snapshot, totals),
      cgef_contribution: driveCgefShare(snapshot, totals),
      cgef_source: snapshot.cgef,
      subtotal: quote.subtotal,
      fee: quote.fee,
      tax: 0,
      total: Math.round((quote.subtotal + quote.fee) * 100) / 100,
      contribution_total: contributionTotal,
      child_contribution: totals.toChild,
      team_contribution: totals.toTeam,
      designee_contribution: totals.toDesignee,
    })
    .select("id")
    .single();
  if (orderInsert.error) throw new Error("We couldn't create your order. Please try again.");
  const orderId = orderInsert.data.id;
  const byId = new Map(products.map((product) => [product.product_id, product]));

  const itemRows = lines.map((line) => {
    const product = byId.get(line.product_id);
    if (!product) throw new Error("An order item is no longer available. Please review your cart.");
    return {
      order_id: orderId,
      product_id: product.product_id,
      brand: product.brand,
      product_name: product.product_name,
      unit_size: product.unit_size,
      drive_section: product.drive_section,
      image_url: product.image_url,
      qty: line.qty,
      unit_price: product.fanpact_price,
      line_subtotal: (cents(product.fanpact_price) * line.qty) / 100,
      contribution_per_unit: product.contribution_per_unit,
      child_share_per_unit: product.child_share_per_unit,
      team_share_per_unit: product.team_share_per_unit,
      contribution_total: (cents(product.contribution_per_unit) * line.qty) / 100,
    };
  });
  const itemsInsert = await supabaseAdmin.from("cg_drive_order_items").insert(itemRows);
  if (itemsInsert.error) {
    await supabaseAdmin.from("cg_drive_orders").delete().eq("id", orderId);
    throw new Error("We couldn't save your order items. Please try again.");
  }

  const stripe = stripeClient();
  try {
    const priceIds = new Map<string, string>();
    for (const line of lines) {
      const product = byId.get(line.product_id);
    if (!product) throw new Error("An order item is no longer available. Please review your cart.");
      const amount = cents(product.fanpact_price);
      const priceKey = `product:${product.product_id}:${amount}`;
      priceIds.set(
        line.product_id,
        await ensureStripePrice({
          stripe,
          priceKey,
          name: `${product.brand} ${product.product_name}`,
          amountCents: amount,
          taxCode: PHYSICAL_GOODS_TAX_CODE,
          productId: product.product_id,
        }),
      );
    }
    const feePrice = await ensureStripePrice({
      stripe,
      priceKey: `card-fee:${cents(quote.fee)}`,
      name: "Card processing fee",
      amountCents: cents(quote.fee),
      taxCode: NONTAXABLE_TAX_CODE,
    });
    const base = new URL(origin).origin;
    const session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        allowed_payment_method_types: ["card"],
        customer_email: auth.user.email,
        client_reference_id: orderId,
        line_items: [
          ...lines.map((line) => {
            const price = priceIds.get(line.product_id);
            if (!price) throw new Error("A Stripe price is unavailable. Please try again.");
            return { price, quantity: line.qty };
          }),
          { price: feePrice, quantity: 1 },
        ],
        billing_address_collection: "required",
        automatic_tax: { enabled: true },
        adaptive_pricing: { enabled: false },
        shipping_options: [
          {
            shipping_rate_data: {
              type: "fixed_amount",
              fixed_amount: { amount: 0, currency: "usd" },
              display_name: "Pickup at Center Grove High School - $0",
            },
          },
        ],
        success_url: `${base}/center-grove/pantry-drive/confirmation?order=${orderId}&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${base}/center-grove/pantry-drive/cart`,
        metadata: { order_id: orderId, user_id: userId, order_type: "drive", drive_quarter: QUARTER },
        payment_intent_data: {
          metadata: { order_id: orderId, user_id: userId, order_type: "drive", drive_quarter: QUARTER },
        },
      },
      { idempotencyKey: `cg-drive-order-${orderId}` },
    );
    if (session.livemode || !session.url) throw new Error("Stripe did not return a test checkout.");
    const updated = await supabaseAdmin
      .from("cg_drive_orders")
      .update({ stripe_checkout_session_id: session.id, updated_at: new Date().toISOString() })
      .eq("id", orderId);
    if (updated.error) {
      await stripe.checkout.sessions.expire(session.id).catch(() => undefined);
      throw new Error("We couldn't link the Stripe checkout to your order.");
    }
    return session.url;
  } catch (error) {
    await supabaseAdmin.from("cg_drive_orders").delete().eq("id", orderId).eq("status", "pending");
    throw userMessage(error, "We couldn't open Stripe checkout. Please try again.");
  }
}

const ORDER_COLUMNS =
  "id, order_number, status, order_type, drive_quarter, designee_type, designee_name, child_first_name, child_team_name, subtotal, tax, fee, total, contribution_total, child_contribution, team_contribution, designee_contribution, created_at";

async function readDriveOrder(supabase: Client, userId: string, orderId: string): Promise<CGDriveOrderDTO | null> {
  const order = await supabase
    .from("cg_drive_orders")
    .select(ORDER_COLUMNS)
    .eq("id", orderId)
    .eq("user_id", userId)
    .maybeSingle();
  if (order.error) throw new Error("We couldn't load that Pantry Drive order. Please try again.");
  if (!order.data) return null;
  const items = await supabase
    .from("cg_drive_order_items")
    .select("id, product_id, brand, product_name, unit_size, drive_section, image_url, qty, unit_price, line_subtotal, contribution_total")
    .eq("order_id", orderId)
    .order("drive_section")
    .order("product_name");
  if (items.error) throw new Error("We couldn't load the order items. Please try again.");
  return {
    id: order.data.id,
    orderNumber: order.data.order_number,
    status: order.data.status as CGDriveOrderStatus,
    orderType: "drive",
    driveQuarter: order.data.drive_quarter,
    designeeType: order.data.designee_type as CGDesignationType,
    designeeName: order.data.designee_name,
    childFirstName: order.data.child_first_name,
    childTeamName: order.data.child_team_name,
    subtotal: order.data.subtotal,
    tax: order.data.tax,
    fee: order.data.fee,
    total: order.data.total,
    contributionTotal: order.data.contribution_total,
    childContribution: order.data.child_contribution,
    teamContribution: order.data.team_contribution,
    designeeContribution: order.data.designee_contribution,
    createdAt: order.data.created_at,
    items: items.data.map((item) => ({
      id: item.id,
      productId: item.product_id,
      brand: item.brand,
      productName: item.product_name,
      unitSize: item.unit_size,
      driveSection: item.drive_section,
      imageUrl: item.image_url,
      qty: item.qty,
      unitPrice: item.unit_price,
      lineSubtotal: item.line_subtotal,
      contributionTotal: item.contribution_total,
    })),
  };
}

export async function getDriveOrder(supabase: Client, userId: string, orderId: string) {
  return readDriveOrder(supabase, userId, orderId);
}

/** Verifies Stripe itself before marking an order paid; a browser success URL alone proves nothing. */
export async function verifyDriveCheckout(
  supabase: Client,
  userId: string,
  orderId: string,
  sessionId: string,
): Promise<CGDriveOrderDTO | null> {
  const own = await supabase
    .from("cg_drive_orders")
    .select("id, status, stripe_checkout_session_id, subtotal, fee")
    .eq("id", orderId)
    .eq("user_id", userId)
    .maybeSingle();
  if (own.error) throw new Error("We couldn't check your order. Please try again.");
  if (!own.data || own.data.stripe_checkout_session_id !== sessionId) return null;

  const stripe = stripeClient();
  let session: Stripe.Checkout.Session;
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId);
  } catch {
    throw new Error("Stripe couldn't confirm this payment yet. Please try again.");
  }
  if (
    session.livemode ||
    session.client_reference_id !== orderId ||
    session.metadata?.["order_id"] !== orderId ||
    session.metadata?.["user_id"] !== userId
  ) {
    throw new Error("This Stripe checkout does not match your Pantry Drive order.");
  }
  if (session.payment_status !== "paid") {
    throw new Error("Stripe hasn't confirmed this payment yet. You can return to your cart or try again shortly.");
  }
  const expected = cents(own.data.subtotal) + cents(own.data.fee);
  if (session.amount_subtotal !== expected) {
    throw new Error("Stripe's payment total does not match your order. Please contact info@fanpact.net.");
  }

  if (own.data.status === "pending") {
    // Record the receipt from Stripe's own line items, so the order shows what was charged.
    let receipt;
    try {
      const lineItems = await stripe.checkout.sessions
        .listLineItems(sessionId, { limit: 100, expand: ["data.taxes"] })
        .autoPagingToArray({ limit: 1000 });
      receipt = driveReceiptFromStripe(
        lineItems.map((line) => ({
          amountSubtotal: line.amount_subtotal,
          amountTax: line.amount_tax,
          isFee: (line.price?.metadata?.["price_key"] ?? "").startsWith("card-fee:"),
        })),
        { amountTax: session.total_details?.amount_tax ?? 0, amountTotal: session.amount_total ?? 0 },
      );
    } catch {
      throw new Error("Stripe couldn't confirm this payment yet. Please try again.");
    }
    if (
      cents(receipt.subtotal) !== cents(own.data.subtotal) ||
      cents(receipt.fee) !== cents(own.data.fee) ||
      cents(receipt.subtotal) + cents(receipt.fee) + cents(receipt.tax) !== cents(receipt.total)
    ) {
      throw new Error("Stripe's payment total does not match your order. Please contact info@fanpact.net.");
    }
    if (receipt.feeTax !== 0) {
      console.error(`[cg-drive-checkout] Stripe taxed the card processing fee on order ${orderId}`);
    }
    const { subtotal, fee, tax, total } = receipt;
    const paymentIntent = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
    const paid = await supabaseAdmin
      .from("cg_drive_orders")
      .update({
        status: "paid",
        subtotal,
        fee,
        tax,
        total,
        stripe_payment_intent_id: paymentIntent ?? null,
        paid_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", orderId)
      .eq("status", "pending");
    if (paid.error) throw new Error("Payment was confirmed, but we couldn't update your order. Please contact info@fanpact.net.");
  }
  // Clearing only the first confirmation avoids an old receipt wiping a later cart.
  if (own.data.status === "pending") {
    await supabaseAdmin.from("cg_drive_lists").update({ cart: [] }).eq("user_id", userId);
  }
  return readDriveOrder(supabase, userId, orderId);
}
