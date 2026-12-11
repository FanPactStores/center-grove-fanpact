import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { usd } from "@/lib/format";
import type { CGDriveOrderDTO } from "@/lib/cg-drive-checkout.server";
import { resetDriveList } from "@/lib/cg-drive-queries";
import { useCGDrive } from "@/lib/cg-drive-status";
import { CGCard, CGNotice, cgButtonStyle } from "./CGAccountUI";
import { CGDriveProductImage } from "./CGDriveProductImage";

export const CG_DRIVE_PICKUP_NOTICE =
  "Pickup: Center Grove High School. Estimated date: February 15. Exact days and times will be posted here and emailed to you as soon as they're set. If an item arrives short, we'll tell you at pickup.";

export const CG_DRIVE_STATUS_LABELS = {
  paid: "Paid",
  ready_for_pickup: "Ready for pickup",
  picked_up: "Picked up",
  pending: "Payment pending",
  cancelled: "Cancelled",
} as const;

/** Purchase-time order details; nothing here is re-read from the changing catalog or team setup. */
export function CGDriveOrderDetails({ order, confirmation = false }: { order: CGDriveOrderDTO; confirmation?: boolean }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [starting, setStarting] = useState(false);
  const [resetError, setResetError] = useState(false);
  const { ordering } = useCGDrive();
  const row = "grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3";

  const startAnother = async () => {
    if (!ordering.canOrder) return;
    setStarting(true);
    setResetError(false);
    try {
      await resetDriveList();
      await queryClient.invalidateQueries({ queryKey: ["cg", "drive-list"] });
      await queryClient.invalidateQueries({ queryKey: ["cg", "drive-cart"] });
      await navigate({ to: "/center-grove/pantry-drive", search: { step: 1 } });
    } catch {
      setResetError(true);
      setStarting(false);
    }
  };

  return (
    <div className="space-y-6">
      {confirmation ? (
        <CGNotice tone="success">Payment confirmed. Thank you for supporting Center Grove.</CGNotice>
      ) : null}

      <CGCard>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Order number</p>
            <p className="mt-1 font-display text-2xl" data-testid="cg-drive-order-number">{order.orderNumber}</p>
          </div>
          <span className="rounded-full border border-border px-3 py-1 text-xs font-semibold uppercase tracking-wider">
            {CG_DRIVE_STATUS_LABELS[order.status]}
          </span>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          Placed {new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(new Date(order.createdAt))} · {order.driveQuarter}
        </p>
      </CGCard>

      <CGCard title="Your items">
        <ul className="divide-y divide-border">
          {order.items.map((item) => {
            const name = `${item.brand} ${item.productName}`;
            return (
              <li key={item.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-4 first:pt-0 last:pb-0">
                <CGDriveProductImage imageUrl={item.imageUrl} brand={item.brand} alt={name} className="h-14 w-14" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{name}</p>
                  <p className="text-xs text-muted-foreground">
                    {item.qty} × {usd(item.unitPrice)}{item.unitSize ? ` · ${item.unitSize}` : ""}
                  </p>
                </div>
                <span className="text-sm font-semibold tabular-nums">{usd(item.lineSubtotal)}</span>
              </li>
            );
          })}
        </ul>
      </CGCard>

      <CGCard title="Order total">
        <dl className="space-y-2 text-base">
          <div className={row}><dt>Subtotal</dt><dd className="tabular-nums" data-testid="cg-drive-order-subtotal">{usd(order.subtotal)}</dd></div>
          <div className={row}><dt>Card processing fee</dt><dd className="tabular-nums" data-testid="cg-drive-order-fee">{usd(order.fee)}</dd></div>
          <div className={row}><dt>Tax</dt><dd className="tabular-nums" data-testid="cg-drive-order-tax">{usd(order.tax)}</dd></div>
          <div className={`${row} border-t border-border pt-3 text-lg font-semibold`}>
            <dt>Total paid</dt><dd className="tabular-nums" data-testid="cg-drive-order-total">{usd(order.total)}</dd>
          </div>
        </dl>
        <p className="mt-2 text-xs text-muted-foreground">
          Covers the card company's charge for this order. FanPact keeps none of it.
        </p>
        <div className="mt-5 border-t border-border pt-4 text-sm" data-testid="cg-drive-order-contribution">
          <p className="font-semibold">Your contribution: {usd(order.contributionTotal)}</p>
          {order.designeeType === "child" ? (
            <>
              <p className="mt-1">{usd(order.childContribution)} to {order.childFirstName ?? order.designeeName}</p>
              <p>{usd(order.teamContribution)} to {order.childTeamName ?? "Center Grove Community Alliance Fund"}</p>
            </>
          ) : (
            <p className="mt-1">{usd(order.designeeContribution)} to {order.designeeName}</p>
          )}
        </div>
      </CGCard>

      <CGCard title="Pickup">
        <p className="text-sm leading-6">{CG_DRIVE_PICKUP_NOTICE}</p>
      </CGCard>

      {confirmation ? (
        <div>
          <Button size="lg" style={cgButtonStyle} className="w-full sm:w-auto" disabled={starting || !ordering.canOrder} onClick={() => void startAnother()}>
            {starting ? "Opening a fresh list…" : "Start another drive order"}
          </Button>
          {ordering.canOrder ? (
            <p className="mt-2 text-sm text-muted-foreground">Your new list starts empty and has its own $50 minimum.</p>
          ) : (
            <p className="mt-2 text-sm font-semibold" data-testid="cg-drive-ordering-locked">{ordering.message}</p>
          )}
          {resetError ? <div className="mt-3"><CGNotice tone="error">We couldn't open a fresh list. Please try again.</CGNotice></div> : null}
        </div>
      ) : null}
    </div>
  );
}
