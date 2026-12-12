import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { cgMeQuery } from "@/lib/cg-account-queries";
import { checkoutGate } from "@/lib/cg-checkout";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { usd } from "@/lib/format";
import { driveTotals } from "@/lib/cg-drive-list";
import {
  driveCartAsItems,
  driveMinimumMessage,
  driveSavings,
  groupDriveLines,
  type CGDriveCartLine,
} from "@/lib/cg-drive-order";
import { cgCreateDriveCheckout, cgDriveFeeQuote } from "@/lib/cg-drive-order.functions";
import { cgDriveCartKey, cgDriveCartQuery, cgDriveProductsQuery, saveDriveCart } from "@/lib/cg-drive-queries";
import { useCGDrive } from "@/lib/cg-drive-status";
import { CGCard, CGNotice, cgButtonStyle } from "./CGAccountUI";
import { useDriveContribution } from "./CGDriveChecklist";
import { CGDriveProductImage } from "./CGDriveProductImage";
import { CGDriveOrderTotals } from "./CGDriveReview";

/** The Pantry Drive cart: only drive products, never mixed with the everyday cart. */
export function CGDriveCart({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const productsQuery = useQuery(cgDriveProductsQuery);
  const cartQuery = useQuery(cgDriveCartQuery(userId));
  const { contribution, ready: contributionReady } = useDriveContribution();
  const quote = useServerFn(cgDriveFeeQuote);
  const createCheckout = useServerFn(cgCreateDriveCheckout);
  const [saveError, setSaveError] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const { ordering } = useCGDrive();
  const navigate = useNavigate();
  // Choose once: an account that never chose is asked before checkout (the server checks again).
  const me = useQuery(cgMeQuery);
  const gate = checkoutGate({
    signedIn: true,
    chosen: me.data && me.data.userId === userId ? me.data.designationChosen : undefined,
    cart: "drive-cart",
  });

  const products = useMemo(() => (productsQuery.data ?? []).filter((p) => p.active), [productsQuery.data]);
  const lines = useMemo(() => cartQuery.data ?? [], [cartQuery.data]);
  const groups = useMemo(() => groupDriveLines(lines, products), [lines, products]);
  const signature = lines.map((l) => `${l.product_id}:${l.qty}`).join(",");

  const feeQuery = useQuery({
    queryKey: ["cg", "drive-fee", "cart", userId, signature],
    enabled: cartQuery.data !== undefined && signature !== "",
    staleTime: 0,
    queryFn: () => quote({ data: { source: "cart" } }),
  });

  if (cartQuery.isError || productsQuery.isError) {
    return (
      <div className="space-y-3">
        <CGNotice tone="error">We couldn't load your Pantry Drive cart. Please try again.</CGNotice>
        <Button
          variant="outline"
          onClick={() => {
            void cartQuery.refetch();
            void productsQuery.refetch();
          }}
        >
          Try again
        </Button>
      </div>
    );
  }
  if (!cartQuery.data || !productsQuery.data) return <p className="text-sm text-muted-foreground">Loading your cart…</p>;

  if (groups.length === 0) {
    return (
      <CGCard title="Your Pantry Drive cart is empty">
        <p className="text-sm text-muted-foreground">
          {ordering.canOrder
            ? 'Review your list and choose "List complete? Add to cart" to start your order.'
            : ordering.message}
        </p>
        <Button asChild className="mt-4" style={cgButtonStyle}>
          <Link to="/center-grove/pantry-drive/review">Review my list</Link>
        </Button>
      </CGCard>
    );
  }

  const remove = async (productId: string) => {
    if (!ordering.canEditList) return;
    const next: CGDriveCartLine[] = lines.filter((l) => l.product_id !== productId);
    setSaveError(false);
    queryClient.setQueryData(cgDriveCartKey(userId), next);
    try {
      await saveDriveCart(userId, next);
    } catch {
      setSaveError(true);
      void cartQuery.refetch();
    }
  };

  const totals = driveTotals(driveCartAsItems(lines), products, contribution.child ? "child" : "alliance");
  const minimumMessage = driveMinimumMessage(totals.subtotal);

  const checkout = async () => {
    if (!ordering.canOrder) return;
    if (gate.step === "choose") {
      return void navigate({ to: "/center-grove/welcome", search: { prompt: "choose", next: gate.next } });
    }
    if (gate.step !== "checkout") return;
    setCheckingOut(true);
    setCheckoutError(null);
    try {
      const { url } = await createCheckout({});
      window.location.assign(url);
    } catch (error) {
      setCheckoutError(error instanceof Error && error.message ? error.message : "We couldn't open Stripe checkout. Please try again.");
      setCheckingOut(false);
    }
  };

  return (
    <div className="space-y-8">
      {saveError ? <CGNotice tone="error">We couldn't save that change. Please try again.</CGNotice> : null}

      {!ordering.canOrder && ordering.message ? (
        <div className="space-y-3" data-testid="cg-drive-ordering-locked">
          <CGNotice>{ordering.message}</CGNotice>
          {ordering.phase === "closed" ? (
            <Button asChild style={cgButtonStyle}>
              <Link to="/center-grove/shop">Shop everyday products</Link>
            </Button>
          ) : null}
        </div>
      ) : null}

      <p className="text-sm text-muted-foreground">
        These items are ordered and picked up separately from anything in your everyday cart.{" "}
        {ordering.canEditList ? (
          <Link to="/center-grove/pantry-drive/review" className="font-semibold underline">
            Change my list
          </Link>
        ) : null}
      </p>

      {groups.map((group) => (
        <section key={group.section} aria-label={group.section} className="space-y-3">
          <h2 className="border-b border-border pb-2 font-display text-2xl tracking-tight">{group.section}</h2>
          <ul className="space-y-3">
            {group.lines.map(({ line, product }) => {
              const name = `${product.brand} ${product.product_name}`;
              return (
                <li
                  key={product.product_id}
                  className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 rounded-2xl border border-border bg-card p-4"
                  aria-label={name}
                  data-testid="cg-drive-cart-line"
                >
                  <CGDriveProductImage imageUrl={product.image_url} brand={product.brand} alt={name} className="h-14 w-14" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{name}</p>
                    <p className="text-xs text-muted-foreground">
                      {line.qty} x {usd(product.fanpact_price)}
                    </p>
                    {ordering.canEditList ? (
                      <button
                        type="button"
                        className="mt-1 text-sm font-semibold underline"
                        aria-label={`Remove ${name}`}
                        onClick={() => void remove(product.product_id)}
                      >
                        Remove
                      </button>
                    ) : null}
                  </div>
                  <span className="text-base font-semibold tabular-nums">
                    {usd((Math.round(product.fanpact_price * 100) * line.qty) / 100)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <CGCard title="Order summary">
        <CGDriveOrderTotals
          subtotal={totals.subtotal}
          savings={driveSavings(lines, products)}
          fee={feeQuery.data && !feeQuery.isError ? feeQuery.data.fee : null}
          feeFailed={feeQuery.isError}
          contribution={contribution}
          contributionReady={contributionReady}
          toChild={totals.toChild}
          toTeam={totals.toTeam}
          toDesignee={totals.toDesignee}
        />
        <p className="mt-4 text-sm text-muted-foreground">Pickup at Center Grove High School - $0</p>
        <div className="mt-4">
          <Button
            size="lg"
            style={cgButtonStyle}
            className="w-full"
            disabled={!ordering.canOrder || minimumMessage !== null || checkingOut || !feeQuery.data || feeQuery.isError || gate.step === "wait"}
            onClick={() => void checkout()}
          >
            {checkingOut ? "Opening Stripe checkout…" : "Pantry Drive checkout"}
          </Button>
          <p className="mt-2 text-center text-sm text-muted-foreground" data-testid="cg-drive-checkout-note">
            {(ordering.canOrder ? null : ordering.message) ?? minimumMessage ?? "Secure test checkout with Stripe. Use Stripe test cards only; no real money moves."}
          </p>
          {checkoutError ? (
            <div className="mt-3">
              <CGNotice tone="error">{checkoutError}</CGNotice>
            </div>
          ) : null}
        </div>
      </CGCard>
    </div>
  );
}
