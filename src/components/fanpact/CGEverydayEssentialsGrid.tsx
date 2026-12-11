import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { PRODUCTS, type Product } from "@/data/products";
import { CG_ESSENTIALS_TILES, essentialsTileCells } from "@/lib/cg-essentials";

// The real product photos (the same files the product pages use), keyed by product slug.
const PHOTOS = import.meta.glob<string>("../../assets/products/*.jpg", {
  eager: true,
  query: "?url",
  import: "default",
});
const photoOf = (product: Product) => PHOTOS[`../../assets/products/${product.slug}.jpg`];

const TILES = CG_ESSENTIALS_TILES.map((tile) => ({ tile, cells: essentialsTileCells(tile, PRODUCTS, photoOf) }));

/** Center Grove's Everyday Essentials: each tile is four real product photos with its name below, one link. */
export function CGEverydayEssentialsGrid({ id }: { id?: string }) {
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
          {TILES.map(({ tile, cells }) => (
            <Link
              key={tile.label}
              to="/center-grove/shop/$category"
              params={{ category: tile.category }}
              data-testid="cg-essentials-tile"
              className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card p-3 transition-all duration-200 hover:border-[var(--brand-accent)] hover:shadow-lg sm:p-4"
            >
              <div className="grid grid-cols-2 gap-2">
                {cells.map((cell, i) =>
                  cell ? (
                    <div key={cell.product.slug} className="aspect-square overflow-hidden rounded-md bg-white">
                      <img
                        src={cell.image}
                        alt=""
                        loading="lazy"
                        width={300}
                        height={300}
                        className="h-full w-full object-contain p-1 transition-transform duration-300 group-hover:scale-105"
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
