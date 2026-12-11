import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { CG_ESSENTIALS_TILES, essentialsTileCells } from "@/lib/cg-essentials";
import { cgEssentialsPhotosQuery } from "@/lib/cg-essentials-queries";

/** Center Grove's Everyday Essentials: each tile is four real product photos with its name below, one link. */
export function CGEverydayEssentialsGrid({ id }: { id?: string }) {
  const { data: products } = useSuspenseQuery(cgEssentialsPhotosQuery);
  const [failedImages, setFailedImages] = useState<Set<string>>(() => new Set());
  const tiles = CG_ESSENTIALS_TILES.map((tile) => ({
    tile,
    cells: essentialsTileCells(tile, products, (p) =>
      p.image_url && !failedImages.has(p.image_url) ? p.image_url : undefined),
  }));
  return (
    <section id={id} className="border-y border-border bg-[var(--surface-2)]">
      <div className="mx-auto max-w-7xl px-4 py-20 lg:px-8">
        <div className="mb-10 text-center">
          <h2 className="font-display text-4xl tracking-tight md:text-5xl" style={{ color: "var(--brand-accent)" }}>
            Everyday Essentials
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-muted-foreground">
            Shop what your family already buys — every purchase supports Center Grove
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4">
          {tiles.map(({ tile, cells }) => (
            <Link
              key={tile.label}
              to="/center-grove/shop/$category"
              params={{ category: tile.category }}
              aria-label={tile.label}
              data-testid="cg-essentials-tile"
              className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card p-3 transition-all duration-200 hover:border-[var(--brand-accent)] hover:shadow-lg sm:p-4"
            >
              <div className="grid grid-cols-2 gap-2">
                {cells.map((cell, i) =>
                  cell ? (
                    <div key={cell.product.product_id} className="aspect-square overflow-hidden rounded-md bg-card">
                      <img
                        src={cell.image}
                        alt={`${cell.product.brand} ${cell.product.product_name}`}
                        data-product-id={cell.product.product_id}
                        loading="lazy"
                        decoding="async"
                        width={300}
                        height={300}
                        onError={() => setFailedImages((previous) => new Set([...previous, cell.image]))}
                        className="h-full w-full object-contain object-center p-1"
                      />
                    </div>
                  ) : (
                    <div key={`empty-${i}`} aria-hidden="true" className="aspect-square rounded-md bg-muted" />
                  ),
                )}
              </div>
              <div className="mt-3 flex min-w-0 items-center justify-between gap-2">
                <span className="min-w-0 font-semibold leading-tight">{tile.label}</span>
                <ArrowRight
                  className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5"
                  style={{ color: "var(--brand-accent)" }}
                />
              </div>
            </Link>
          ))}
        </div>

        <div className="mt-10 text-center">
          <Link
            to="/center-grove/shop"
            className="inline-flex items-center gap-1 text-sm font-semibold underline-offset-4 hover:underline"
            style={{ color: "var(--brand-accent)" }}
          >
            Browse all everyday products <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}
