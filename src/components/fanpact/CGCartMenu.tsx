import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { usd } from "@/lib/format";
import { CG_DRIVE_CART_LABEL, driveOrderQuote } from "@/lib/cg-drive-order";
import { cgDriveCartQuery, cgDriveProductsQuery } from "@/lib/cg-drive-queries";
import { useCGDrive } from "@/lib/cg-drive-status";
import { cgButtonStyle } from "./CGAccountUI";

/**
 * Center Grove header cart: the everyday cart and the Pantry Drive cart as two
 * separate sections, each with its own checkout button.
 */
export function CGCartMenu({ userId }: { userId: string | null }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const { ordering } = useCGDrive();
  // Only read the drive cart once the menu is opened.
  const cartQuery = useQuery({ ...cgDriveCartQuery(userId ?? ""), enabled: open && userId !== null });
  const productsQuery = useQuery({ ...cgDriveProductsQuery, enabled: open && userId !== null });

  const drive = useMemo(() => {
    if (!cartQuery.data || !productsQuery.data) return null;
    const lines = cartQuery.data;
    return {
      count: lines.reduce((sum, l) => sum + l.qty, 0),
      subtotal: driveOrderQuote(lines, productsQuery.data).subtotal,
    };
  }, [cartQuery.data, productsQuery.data]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Cart"
          className="rounded-full p-2 transition-colors hover:bg-muted"
          style={{ color: "var(--brand-accent)" }}
        >
          <ShoppingBag className="h-5 w-5" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 max-w-[calc(100vw-1.5rem)] space-y-4 p-4">
        <section aria-label="Everyday cart" className="space-y-2">
          <h2 className="text-sm font-bold">Everyday cart</h2>
          <p className="text-xs text-muted-foreground">Everyday store items, shipped to you.</p>
          <Button asChild size="sm" variant="outline" className="w-full">
            <Link to="/center-grove/cart" onClick={close}>
              Everyday cart checkout
            </Link>
          </Button>
        </section>

        <section aria-label={CG_DRIVE_CART_LABEL} className="space-y-2 border-t border-border pt-4">
          <h2 className="text-sm font-bold">{CG_DRIVE_CART_LABEL}</h2>
          {userId === null ? (
            <>
              <p className="text-xs text-muted-foreground">Sign in to see your Pantry Drive order.</p>
              <Button asChild size="sm" variant="outline" className="w-full">
                <Link to="/center-grove/sign-in" onClick={close}>
                  Sign in
                </Link>
              </Button>
            </>
          ) : cartQuery.isError || productsQuery.isError ? (
            <p className="text-xs text-muted-foreground">We couldn't load your Pantry Drive cart.</p>
          ) : !drive ? (
            <p className="text-xs text-muted-foreground">Loading…</p>
          ) : drive.count === 0 ? (
            <>
              <p className="text-xs text-muted-foreground">Nothing in your Pantry Drive cart yet.</p>
              <Button asChild size="sm" variant="outline" className="w-full">
                <Link to="/center-grove/pantry-drive" onClick={close}>
                  My Pantry Drive list
                </Link>
              </Button>
            </>
          ) : (
            <>
              <p className="text-xs text-muted-foreground" data-testid="cg-cart-menu-drive">
                {drive.count} {drive.count === 1 ? "item" : "items"} · {usd(drive.subtotal)}
              </p>
              {ordering.canOrder ? (
                <Button asChild size="sm" className="w-full" style={cgButtonStyle}>
                  <Link to="/center-grove/pantry-drive/cart" onClick={close}>
                    Pantry Drive checkout
                  </Link>
                </Button>
              ) : (
                <>
                  <Button size="sm" className="w-full" style={cgButtonStyle} disabled>
                    Pantry Drive checkout
                  </Button>
                  <p className="text-xs font-semibold" data-testid="cg-cart-menu-locked">
                    {ordering.message}
                  </p>
                  <Link to="/center-grove/pantry-drive/cart" onClick={close} className="text-xs font-semibold underline">
                    View my Pantry Drive cart
                  </Link>
                </>
              )}
            </>
          )}
        </section>
      </PopoverContent>
    </Popover>
  );
}
