import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { usd } from "@/lib/format";
import { cgDriveOrdersQuery } from "@/lib/cg-drive-queries";
import { CGCard } from "./CGAccountUI";
import { CG_DRIVE_STATUS_LABELS } from "./CGDriveOrderDetails";

/** The account's paid Pantry Drive orders, newest first. */
export function CGDriveOrders({ userId }: { userId: string }) {
  const orders = useQuery(cgDriveOrdersQuery(userId));
  return (
    <CGCard title="My Pantry Drive orders">
      {orders.isLoading ? <p className="text-sm text-muted-foreground">Loading your orders…</p> : null}
      {orders.isError ? <p className="text-sm text-muted-foreground">We couldn't load your orders. Please refresh to try again.</p> : null}
      {orders.data?.length === 0 ? (
        <p className="text-sm text-muted-foreground">Your paid Pantry Drive orders will appear here.</p>
      ) : null}
      {orders.data && orders.data.length > 0 ? (
        <ul className="divide-y divide-border" data-testid="cg-drive-orders">
          {orders.data.map((order) => (
            <li key={order.id} className="py-4 first:pt-0 last:pb-0">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                <div className="min-w-0">
                  <Link
                    to="/center-grove/pantry-drive/orders/$orderId"
                    params={{ orderId: order.id }}
                    className="text-sm font-semibold underline"
                  >
                    {order.orderNumber}
                  </Link>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(new Date(order.createdAt))} · {order.driveQuarter}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold tabular-nums">{usd(order.total)}</p>
                  <p className="mt-1 text-xs font-semibold">{CG_DRIVE_STATUS_LABELS[order.status]}</p>
                </div>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground sm:grid-cols-4" data-testid="cg-drive-order-amounts">
                <div><dt>Subtotal</dt><dd className="font-semibold tabular-nums text-foreground">{usd(order.subtotal)}</dd></div>
                <div><dt>Card processing fee</dt><dd className="font-semibold tabular-nums text-foreground">{usd(order.fee)}</dd></div>
                <div><dt>Tax</dt><dd className="font-semibold tabular-nums text-foreground">{usd(order.tax)}</dd></div>
                <div><dt>Total paid</dt><dd className="font-semibold tabular-nums text-foreground">{usd(order.total)}</dd></div>
              </dl>
            </li>
          ))}
        </ul>
      ) : null}
    </CGCard>
  );
}
