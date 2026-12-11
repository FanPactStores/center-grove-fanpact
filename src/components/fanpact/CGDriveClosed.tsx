import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import type { CGDriveItem } from "@/lib/cg-drive-list";
import { groupDriveLines } from "@/lib/cg-drive-order";
import type { CGDriveCatalogProduct } from "@/lib/cg-drive-products";
import { CGCard, CGNotice, cgButtonStyle } from "./CGAccountUI";
import { CGDriveProductImage } from "./CGDriveProductImage";

/** The checklist and review screens while the drive is closed: the saved list, read-only. */
export function CGDriveClosedList({
  message,
  items,
  products,
}: {
  message: string;
  items: CGDriveItem[];
  products: CGDriveCatalogProduct[];
}) {
  const groups = useMemo(() => groupDriveLines(items, products), [items, products]);
  return (
    <div className="space-y-6" data-testid="cg-drive-closed">
      <CGNotice>{message}</CGNotice>
      <div className="flex flex-wrap items-center gap-4">
        <Button asChild style={cgButtonStyle}>
          <Link to="/center-grove/shop">Shop everyday products</Link>
        </Button>
        <Link to="/center-grove/account" className="text-sm font-semibold underline">
          My Pantry Drive orders
        </Link>
      </div>

      {groups.length > 0 ? (
        <CGCard title="Your saved list">
          <p className="text-sm text-muted-foreground">Your list is kept as you left it. It can't be changed while the drive is closed.</p>
          {groups.map((group) => (
            <section key={group.section} aria-label={group.section} className="mt-5">
              <h3 className="border-b border-border pb-2 font-display text-xl tracking-tight">{group.section}</h3>
              <ul className="divide-y divide-border">
                {group.lines.map(({ line, product }) => {
                  const name = `${product.brand} ${product.product_name}`;
                  return (
                    <li
                      key={product.product_id}
                      className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-3"
                      data-testid="cg-drive-closed-line"
                    >
                      <CGDriveProductImage imageUrl={product.image_url} brand={product.brand} alt={name} className="h-12 w-12" />
                      <p className="min-w-0 text-sm font-semibold">{name}</p>
                      <span className="text-sm tabular-nums text-muted-foreground">Qty {line.qty}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </CGCard>
      ) : null}
    </div>
  );
}
