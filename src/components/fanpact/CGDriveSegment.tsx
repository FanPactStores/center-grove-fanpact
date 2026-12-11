import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usd } from "@/lib/format";
import {
  addDriveItem,
  driveCaseOffer,
  driveFullCases,
  driveSizeLabel,
  recommendedQty,
  removeDriveItem,
  setDriveItemQty,
  swapDriveItem,
  CG_DRIVE_MAX_QTY,
  type CGDriveHousehold,
  type CGDriveItem,
  type CGDriveSegment as Segment,
} from "@/lib/cg-drive-list";
import type { CGDriveCatalogProduct } from "@/lib/cg-drive-products";
import { cgButtonStyle } from "./CGAccountUI";
import { CGDriveProductImage } from "./CGDriveProductImage";
import { cgSelectClass } from "./CGChildSchoolForm";

type Update = (change: (items: CGDriveItem[]) => CGDriveItem[]) => void;

function Tag({ children, color = "var(--brand-accent)" }: { children: string; color?: string }) {
  return (
    <span
      className="inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider"
      style={{
        borderColor: `color-mix(in oklab, ${color} 55%, transparent)`,
        background: `color-mix(in oklab, ${color} 14%, transparent)`,
      }}
    >
      {children}
    </span>
  );
}

/** Brand, name, size, price and what one unit is — so a multi-pack photo is never read as the quantity. */
function ProductFacts({
  product,
  compact = false,
  recommended = 0,
}: {
  product: CGDriveCatalogProduct;
  compact?: boolean;
  /** The household's recommended quantity; shown on products that are not on the list yet. */
  recommended?: number;
}) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{product.brand}</div>
      <div className={`${compact ? "text-sm" : "text-base"} font-semibold leading-snug`}>{product.product_name}</div>
      <div className="text-sm text-muted-foreground">{product.unit_size}</div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className={`${compact ? "text-base" : "text-lg"} font-bold`}>{usd(product.fanpact_price)}</span>
        {product.show_savings && product.retail_price > product.fanpact_price ? (
          <span className="text-sm text-muted-foreground line-through">{usd(product.retail_price)}</span>
        ) : null}
        {product.seasonal ? <Tag>Seasonal</Tag> : null}
      </div>
      <div className="mt-0.5 text-xs text-muted-foreground">You receive 1 x {product.unit_size}</div>
      {recommended > 0 ? (
        <div className="mt-0.5 text-xs font-semibold" data-testid="cg-drive-recommended">
          Recommended: {recommended}
        </div>
      ) : null}
    </div>
  );
}

function CaseOffer({
  product,
  qty,
  onBuyCase,
}: {
  product: CGDriveCatalogProduct;
  qty: number;
  onBuyCase: (units: number) => void;
}) {
  const offer = driveCaseOffer(product);
  if (!offer) return null;
  const cases = driveFullCases(product, qty);
  if (cases > 0) {
    return <Tag color="var(--community)">{cases === 1 ? "Full case" : `${cases} full cases`}</Tag>;
  }
  return (
    <button
      type="button"
      className="text-left text-sm font-semibold underline underline-offset-2"
      onClick={() => onBuyCase(offer.units)}
    >
      Buy the full case of {offer.units} - {usd(offer.price)}
    </button>
  );
}

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="inline-flex items-center rounded-full border border-border bg-background" role="group" aria-label={label}>
      <button
        type="button"
        aria-label={`Decrease ${label}`}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
        className="flex h-10 w-10 items-center justify-center rounded-full disabled:opacity-30"
      >
        <Minus className="h-4 w-4" />
      </button>
      <span className="min-w-8 text-center text-base font-semibold tabular-nums" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        aria-label={`Increase ${label}`}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
        className="flex h-10 w-10 items-center justify-center rounded-full disabled:opacity-30"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}
export { Stepper as CGDriveStepper };

function cardName(product: CGDriveCatalogProduct) {
  return `${product.brand} ${product.product_name}`;
}

function ProductCard({
  product,
  item,
  household,
  canSwap,
  swapping,
  onSwap,
  update,
}: {
  product: CGDriveCatalogProduct;
  item: CGDriveItem | undefined;
  household: CGDriveHousehold;
  canSwap: boolean;
  swapping: boolean;
  onSwap: () => void;
  update: Update;
}) {
  const recommended = recommendedQty(product, household);
  return (
    <article
      className="rounded-2xl border border-border bg-card p-4"
      data-testid="cg-drive-card"
      data-product={product.product_id}
      aria-label={cardName(product)}
    >
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-4">
        <CGDriveProductImage
          imageUrl={product.image_url}
          brand={product.brand}
          alt={cardName(product)}
          className="h-24 w-24 sm:h-28 sm:w-28"
        />
        <ProductFacts product={product} recommended={item ? 0 : recommended} />
      </div>

      {item ? (
        <div className="mt-4 space-y-3">
          {item.suggested ? <Tag color="var(--community)">Suggested for you</Tag> : null}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Stepper
              label={`quantity of ${cardName(product)}`}
              value={item.qty}
              min={Math.max(1, product.min_qty)}
              max={CG_DRIVE_MAX_QTY}
              onChange={(qty) => update((items) => setDriveItemQty(items, product, qty))}
            />
            <button
              type="button"
              className="py-2 text-sm font-semibold underline underline-offset-2"
              onClick={() => update((items) => removeDriveItem(items, product.product_id))}
            >
              Remove
            </button>
            {canSwap ? (
              <button
                type="button"
                aria-pressed={swapping}
                className="py-2 text-sm font-semibold underline underline-offset-2"
                onClick={onSwap}
              >
                {swapping ? "Cancel swap" : "Swap"}
              </button>
            ) : null}
          </div>
          {/* Only once the family has changed the line: a starter quantity is not "lowered". */}
          {!item.suggested && recommended > 0 && item.qty < recommended ? (
            <p className="text-xs text-muted-foreground">We recommend {recommended} for a full quarter</p>
          ) : null}
          <CaseOffer
            product={product}
            qty={item.qty}
            onBuyCase={(units) => update((items) => setDriveItemQty(items, product, units))}
          />
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button style={cgButtonStyle} onClick={() => update((items) => addDriveItem(items, product, household))}>
            Add
          </Button>
          <CaseOffer
            product={product}
            qty={0}
            onBuyCase={(units) => update((items) => addDriveItem(items, product, household, units))}
          />
        </div>
      )}
    </article>
  );
}

/** A product that comes in sizes: the family picks the size before it can be added. */
function SizeChoiceCard({
  segmentName,
  sizes,
  household,
  update,
}: {
  segmentName: string;
  sizes: CGDriveCatalogProduct[];
  household: CGDriveHousehold;
  update: Update;
}) {
  const [chosenId, setChosenId] = useState("");
  const first = sizes[0];
  if (!first) return null;
  const chosen = sizes.find((p) => p.product_id === chosenId);
  const shown = chosen ?? first;
  const selectId = `cg-drive-size-${first.product_id}`;
  return (
    <article
      className="rounded-2xl border border-border bg-card p-4"
      data-testid="cg-drive-card"
      data-product={shown.product_id}
      aria-label={cardName(shown)}
    >
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-4">
        <CGDriveProductImage
          imageUrl={shown.image_url}
          brand={shown.brand}
          alt={cardName(shown)}
          className="h-24 w-24 sm:h-28 sm:w-28"
        />
        <ProductFacts product={shown} recommended={recommendedQty(shown, household)} />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div className="min-w-0 space-y-1">
          <label htmlFor={selectId} className="text-sm font-semibold">
            Choose a size
          </label>
          <select
            id={selectId}
            className={cgSelectClass}
            value={chosenId}
            aria-label={`Choose a size: ${segmentName}`}
            onChange={(e) => setChosenId(e.target.value)}
          >
            <option value="">Choose a size</option>
            {sizes.map((p) => (
              <option key={p.product_id} value={p.product_id}>
                {driveSizeLabel(p)} · {p.unit_size} · {usd(p.fanpact_price)}
              </option>
            ))}
          </select>
        </div>
        <Button
          style={cgButtonStyle}
          disabled={!chosen}
          onClick={() => {
            if (chosen) update((items) => addDriveItem(items, chosen, household));
          }}
        >
          Add
        </Button>
      </div>
    </article>
  );
}

/** One segment: its card(s), and the other options expanded inline underneath. */
export function CGDriveSegmentBlock({
  segment,
  items,
  household,
  update,
}: {
  segment: Segment;
  items: CGDriveItem[];
  household: CGDriveHousehold;
  update: Update;
}) {
  const [showOthers, setShowOthers] = useState(false);
  const [swapFrom, setSwapFrom] = useState<string | null>(null);

  const itemFor = (id: string) => items.find((i) => i.product_id === id);
  const listed = segment.products.filter((p) => itemFor(p.product_id));
  const unlisted = segment.products.filter((p) => !itemFor(p.product_id));
  const sizes = unlisted.filter((p) => p.size_variant);
  // Until a size is on the list, the sizes are offered together as one "Choose a size" card.
  const sizeChoice = sizes.length > 0 && !listed.some((p) => p.size_variant);
  const plain = sizeChoice ? unlisted.filter((p) => !p.size_variant) : unlisted;
  const lead = listed.length === 0 && !sizeChoice ? plain[0] : undefined;
  const others = lead ? plain.slice(1) : plain;
  const swapActive = swapFrom !== null && listed.some((p) => p.product_id === swapFrom);
  const open = (showOthers || swapActive) && others.length > 0;
  const othersId = `cg-drive-others-${segment.products[0]?.product_id ?? segment.name}`;

  return (
    <section className="space-y-3" aria-label={segment.name} data-testid="cg-drive-segment">
      <h4 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{segment.name}</h4>
      {listed.map((p) => (
        <ProductCard
          key={p.product_id}
          product={p}
          item={itemFor(p.product_id)}
          household={household}
          canSwap={others.length > 0}
          swapping={swapActive && swapFrom === p.product_id}
          onSwap={() => setSwapFrom((cur) => (cur === p.product_id ? null : p.product_id))}
          update={update}
        />
      ))}
      {sizeChoice ? (
        <SizeChoiceCard segmentName={segment.name} sizes={sizes} household={household} update={update} />
      ) : null}
      {lead ? (
        <ProductCard
          product={lead}
          item={undefined}
          household={household}
          canSwap={false}
          swapping={false}
          onSwap={() => undefined}
          update={update}
        />
      ) : null}

      {others.length > 0 ? (
        <div>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={othersId}
            className="py-1 text-sm font-semibold underline underline-offset-2"
            onClick={() => {
              setShowOthers(!open);
              if (open) setSwapFrom(null);
            }}
          >
            {open ? "Hide other options" : `See other options (${others.length})`}
          </button>
          {open ? (
            <ul id={othersId} className="mt-2 divide-y divide-border rounded-2xl border border-border bg-card">
              {swapActive ? (
                <li className="px-4 py-2 text-xs text-muted-foreground">Pick the product to swap in.</li>
              ) : null}
              {others.map((p) => (
                <li
                  key={p.product_id}
                  className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 p-4 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center"
                  data-testid="cg-drive-option"
                  data-product={p.product_id}
                >
                  <CGDriveProductImage imageUrl={p.image_url} brand={p.brand} alt={cardName(p)} className="h-16 w-16" />
                  <ProductFacts product={p} compact recommended={recommendedQty(p, household)} />
                  <div className="col-span-2 sm:col-span-1">
                    {swapActive && swapFrom ? (
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Swap in ${cardName(p)}`}
                        onClick={() => {
                          update((list) => swapDriveItem(list, swapFrom, p));
                          setSwapFrom(null);
                          setShowOthers(false);
                        }}
                      >
                        Swap in
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Add ${cardName(p)}`}
                        onClick={() => update((list) => addDriveItem(list, p, household))}
                      >
                        Add
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
