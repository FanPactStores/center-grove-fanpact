import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { usd } from "@/lib/format";
import {
  driveTotals,
  removeDriveItem,
  setDriveItemQty,
  CG_DRIVE_MAX_QTY,
  type CGDriveItem,
} from "@/lib/cg-drive-list";
import {
  driveCartFromList,
  driveMinimumMessage,
  driveSavings,
  groupDriveLines,
  isDriveUnreviewed,
} from "@/lib/cg-drive-order";
import { cgDriveFeeQuote } from "@/lib/cg-drive-order.functions";
import { cgDriveCartKey, cgDriveProductsQuery, saveDriveCart } from "@/lib/cg-drive-queries";
import { useCGDrive } from "@/lib/cg-drive-status";
import { CGCard, CGNotice, cgButtonStyle } from "./CGAccountUI";
import { CGDriveClosedList } from "./CGDriveClosed";
import { useDriveContribution, useDriveList, type CGDriveContribution } from "./CGDriveChecklist";
import { CGDriveProductImage } from "./CGDriveProductImage";
import { CGDriveStepper } from "./CGDriveSegment";

/** A value that only changes once it has stopped changing for a moment. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/** Subtotal, savings, processing fee and contributions, shared by the review screen and the drive cart. */
export function CGDriveOrderTotals({
  subtotal,
  savings,
  fee,
  feeFailed,
  contribution,
  contributionReady,
  toChild,
  toTeam,
  toDesignee,
}: {
  subtotal: number;
  savings: number;
  fee: number | null;
  feeFailed: boolean;
  contribution: CGDriveContribution;
  contributionReady: boolean;
  toChild: number;
  toTeam: number;
  toDesignee: number;
}) {
  const row = "grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3";
  return (
    <dl className="space-y-2 text-base" data-testid="cg-drive-order-totals">
      <div className={row}>
        <dt>Subtotal</dt>
        <dd className="font-semibold tabular-nums" data-testid="cg-drive-subtotal">
          {usd(subtotal)}
        </dd>
      </div>
      <div className={row}>
        <dt>Card processing fee</dt>
        <dd className="font-semibold tabular-nums" data-testid="cg-drive-fee">
          {fee !== null ? usd(fee) : feeFailed ? "Unavailable" : "…"}
        </dd>
      </div>
      <p className="-mt-1 text-xs text-muted-foreground">
        Covers the card company's charge for this order. FanPact keeps none of it.
      </p>
      <div className={`${row} text-sm text-muted-foreground`}>
        <dt>Tax</dt>
        <dd>Calculated at checkout</dd>
      </div>
      {savings > 0 ? (
        <p className="pt-1 text-sm font-semibold" style={{ color: "var(--community)" }} data-testid="cg-drive-savings">
          You save {usd(savings)} vs. retail
        </p>
      ) : null}
      {contributionReady ? (
        <div className="border-t border-border pt-3 text-sm" data-testid="cg-drive-contributions">
          <p className="font-semibold">Your contribution</p>
          {contribution.child ? (
            <>
              <p className="mt-1">
                {usd(toChild)} to {contribution.child.firstName}
              </p>
              <p>
                {usd(toTeam)} to {contribution.child.team}
              </p>
            </>
          ) : (
            <p className="mt-1">
              {usd(toDesignee)} to {contribution.designee}
            </p>
          )}
        </div>
      ) : null}
    </dl>
  );
}

/** The review step: the family's list by section, editable, with totals and "Add to cart". */
export function CGDriveReview({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const productsQuery = useQuery(cgDriveProductsQuery);
  const { list, commit, flush, saveState, loadError, reload, current } = useDriveList(userId);
  const { contribution, ready: contributionReady } = useDriveContribution();
  const quote = useServerFn(cgDriveFeeQuote);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState(false);
  const { ordering } = useCGDrive();

  const products = useMemo(() => (productsQuery.data ?? []).filter((p) => p.active), [productsQuery.data]);
  const items = useMemo(() => list?.items ?? [], [list]);
  const groups = useMemo(() => groupDriveLines(items, products), [items, products]);

  // The fee comes from the server, for the list as it is saved.
  const liveSignature = items.map((i) => `${i.product_id}:${i.qty}`).join(",");
  const signature = useSettled(liveSignature, 400);
  const feeQuery = useQuery({
    queryKey: ["cg", "drive-fee", "list", userId, signature],
    enabled: list !== null && productsQuery.data !== undefined && signature !== "",
    staleTime: 0,
    queryFn: async () => {
      await flush();
      return quote({ data: { source: "list" } });
    },
  });

  if (loadError || productsQuery.isError) {
    return (
      <div className="space-y-3">
        <CGNotice tone="error">We couldn't load your Pantry Drive list. Please try again.</CGNotice>
        <Button
          variant="outline"
          onClick={() => {
            void reload();
            void productsQuery.refetch();
          }}
        >
          Try again
        </Button>
      </div>
    );
  }
  if (!list || !productsQuery.data) return <p className="text-sm text-muted-foreground">Loading your list…</p>;

  // Closed: the list can be read, not changed or ordered.
  if (!ordering.canEditList) {
    return <CGDriveClosedList message={ordering.message ?? ""} items={items} products={products} />;
  }

  if (!list.household || groups.length === 0) {
    return (
      <CGCard title="Your list is empty">
        <p className="text-sm text-muted-foreground">Add a few products to your list, then come back to review it.</p>
        <Button asChild className="mt-4" style={cgButtonStyle}>
          <Link to="/center-grove/pantry-drive">Build my list</Link>
        </Button>
      </CGCard>
    );
  }

  const update = (change: (items: CGDriveItem[]) => CGDriveItem[]) => {
    const now = current.current;
    if (!now?.household) return;
    commit({ household: now.household, items: change(now.items) });
  };

  const totals = driveTotals(items, products, contribution.child ? "child" : "alliance");
  const savings = driveSavings(items, products);
  const minimumMessage = driveMinimumMessage(totals.subtotal);
  // Never show a fee worked out for an earlier version of the list.
  const feeFresh = !feeQuery.isError && signature === liveSignature;

  const addToCart = async () => {
    if (!ordering.canOrder) return;
    setAdding(true);
    setAddError(false);
    try {
      await flush();
      const lines = driveCartFromList(current.current?.items ?? [], products);
      await saveDriveCart(userId, lines);
      queryClient.setQueryData(cgDriveCartKey(userId), lines);
      await navigate({ to: "/center-grove/pantry-drive/cart" });
    } catch {
      setAddError(true);
      setAdding(false);
    }
  };

  return (
    <div className="space-y-8">
      {saveState === "error" ? (
        <CGNotice tone="error">
          We couldn't save your latest changes.{" "}
          <button type="button" className="font-semibold underline" onClick={() => void flush()}>
            Try again
          </button>
        </CGNotice>
      ) : null}

      <Link to="/center-grove/pantry-drive" search={{ step: 1 }} className="text-sm font-semibold underline">
        Back to my list
      </Link>

      {groups.map((group) => (
        <section key={group.section} aria-label={group.section} className="space-y-3" data-testid="cg-drive-review-section">
          <h2 className="border-b border-border pb-2 font-display text-2xl tracking-tight">{group.section}</h2>
          <ul className="space-y-3">
            {group.lines.map(({ line, product }) => {
              const name = `${product.brand} ${product.product_name}`;
              return (
                <li
                  key={product.product_id}
                  className="rounded-2xl border border-border bg-card p-4"
                  aria-label={name}
                  data-testid="cg-drive-review-line"
                  data-product={product.product_id}
                >
                  <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-4">
                    <CGDriveProductImage imageUrl={product.image_url} brand={product.brand} alt={name} className="h-16 w-16" />
                    <div className="min-w-0">
                      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{product.brand}</p>
                      <p className="text-sm font-semibold">{product.product_name}</p>
                      <p className="text-xs text-muted-foreground">
                        {usd(product.fanpact_price)} each{product.unit_size ? ` · ${product.unit_size}` : ""}
                      </p>
                      {isDriveUnreviewed(line) ? (
                        <p
                          className="mt-1.5 inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                          style={{
                            borderColor: "color-mix(in oklab, var(--brand-accent) 55%, transparent)",
                            background: "color-mix(in oklab, var(--brand-accent) 12%, transparent)",
                          }}
                          data-testid="cg-drive-not-reviewed"
                        >
                          Suggested - not reviewed
                        </p>
                      ) : null}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <CGDriveStepper
                      label={`quantity of ${name}`}
                      value={line.qty}
                      min={Math.max(1, product.min_qty)}
                      max={CG_DRIVE_MAX_QTY}
                      onChange={(qty) => update((now) => setDriveItemQty(now, product, qty))}
                    />
                    <button
                      type="button"
                      className="min-h-10 text-sm font-semibold underline"
                      aria-label={`Remove ${name}`}
                      onClick={() => update((now) => removeDriveItem(now, product.product_id))}
                    >
                      Remove
                    </button>
                    <span className="ml-auto text-base font-semibold tabular-nums">
                      {usd(Math.round(product.fanpact_price * 100) * line.qty / 100)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <CGCard title="Totals">
        <CGDriveOrderTotals
          subtotal={totals.subtotal}
          savings={savings}
          fee={feeFresh && feeQuery.data ? feeQuery.data.fee : null}
          feeFailed={feeQuery.isError}
          contribution={contribution}
          contributionReady={contributionReady}
          toChild={totals.toChild}
          toTeam={totals.toTeam}
          toDesignee={totals.toDesignee}
        />
        <div className="mt-6">
          <Button
            size="lg"
            style={cgButtonStyle}
            className="w-full"
            disabled={!ordering.canOrder || minimumMessage !== null || adding}
            onClick={() => void addToCart()}
          >
            List complete? Add to cart
          </Button>
          {!ordering.canOrder && ordering.message ? (
            <p className="mt-2 text-center text-sm font-semibold" data-testid="cg-drive-ordering-locked">
              {ordering.message}
            </p>
          ) : null}
          {minimumMessage ? (
            <p className="mt-2 text-center text-sm text-muted-foreground" data-testid="cg-drive-minimum-message">
              {minimumMessage}
            </p>
          ) : null}
          {addError ? (
            <div className="mt-3">
              <CGNotice tone="error">We couldn't add your list to the cart. Please try again.</CGNotice>
            </div>
          ) : null}
        </div>
      </CGCard>
    </div>
  );
}
