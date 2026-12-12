import { Link, createFileRoute } from "@tanstack/react-router";
import { Minus, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { cgMeQuery } from "@/lib/cg-account-queries";
import { useCGSession } from "@/lib/cg-auth";
import { CG_CHECKOUT_SIGN_IN_MESSAGE, checkoutGate } from "@/lib/cg-checkout";
import { PRODUCTS, productImage } from "@/data/products";
import { STORES } from "@/data/stores";
import { ContributionCallout } from "@/components/fanpact/ContributionCallout";
import { Button } from "@/components/ui/button";
import { usd } from "@/lib/format";
import { useCGDesignation } from "@/lib/cg-designation-hooks";
import { CGDesignationModal } from "@/components/fanpact/CGDesignationModal";
import { useNavigate } from "@tanstack/react-router";

export const Route = createFileRoute("/center-grove/cart")({
  head: () => ({ meta: [{ title: "Cart — Center Grove × FanPact" }] }),
  component: ButlerCart,
});

/** The cart is kept in this browser so it is still there after signing in or creating an account. */
const CART_KEY = "cg-everyday-cart";
type SavedLine = { slug: string; qty: number };
function readSavedCart(): SavedLine[] | null {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(CART_KEY) ?? "null");
    if (!Array.isArray(raw)) return null;
    const lines = raw.flatMap((line: unknown): SavedLine[] => {
      if (typeof line !== "object" || line === null) return [];
      const { slug, qty } = line as Record<string, unknown>;
      return typeof slug === "string" && typeof qty === "number" && Number.isInteger(qty) && qty >= 1 && qty <= 99
        ? [{ slug, qty }]
        : [];
    });
    return lines.length > 0 ? lines : null;
  } catch {
    return null;
  }
}
function writeSavedCart(lines: SavedLine[]) {
  try {
    if (lines.length > 0) window.localStorage.setItem(CART_KEY, JSON.stringify(lines));
    else window.localStorage.removeItem(CART_KEY);
  } catch {
    // Storage unavailable: the cart simply starts over.
  }
}

function ButlerCart() {
  const store = STORES["center-grove"];
  const initial = ["tide-pods-original-81ct", "gatorade-thirst-quencher-variety-24pk", "nike-dri-fit-training-tee"]
    .map((s) => ({ product: PRODUCTS.find((p) => p.slug === s)!, qty: s === "nike-dri-fit-training-tee" ? 2 : 1 }))
    .filter((i) => i.product);
  const [items, setItems] = useState(initial);
  // Bring back the cart as it was left (for example before signing in to check out).
  const restored = useRef(false);
  useEffect(() => {
    if (!restored.current) {
      restored.current = true;
      const saved = readSavedCart();
      if (saved) {
        setItems(
          saved.flatMap(({ slug, qty }) => {
            const product = PRODUCTS.find((p) => p.slug === slug);
            return product ? [{ product, qty }] : [];
          }),
        );
        return;
      }
    }
    writeSavedCart(items.map((i) => ({ slug: i.product.slug, qty: i.qty })));
  }, [items]);
  // Sign in to buy, and choose once: the rules are checkoutGate.
  const { ready, session } = useCGSession();
  const signedIn = session !== null;
  const me = useQuery({ ...cgMeQuery, enabled: signedIn });
  const gate = checkoutGate({
    signedIn,
    chosen: me.data && me.data.userId === session?.user.id ? me.data.designationChosen : undefined,
    cart: "cart",
  });
  const { designation, set: setDesignation } = useCGDesignation();
  const [pickerOpen, setPickerOpen] = useState(false);
  const navigate = useNavigate();

  const subtotal = items.reduce((s, i) => s + i.product.price * i.qty, 0);
  const contribution = items.reduce((s, i) => s + i.product.contribution * i.qty, 0);
  const shipping = subtotal > 50 ? 0 : 6.99;
  const tax = Math.round(subtotal * 0.07 * 100) / 100;
  const total = subtotal + shipping + tax;

  const setQty = (slug: string, qty: number) =>
    setItems((prev) => prev.map((i) => i.product.slug === slug ? { ...i, qty: Math.max(1, qty) } : i));
  const remove = (slug: string) => setItems((prev) => prev.filter((i) => i.product.slug !== slug));

  return (
    <main className="mx-auto max-w-7xl px-4 py-12 lg:px-8">
      <h1 className="font-display text-5xl tracking-tight">Cart</h1>
      <p className="mt-2 text-muted-foreground">{items.length} item{items.length !== 1 ? "s" : ""} · designated to {store.fundName}</p>

      {items.length === 0 ? (
        <div className="mt-12 rounded-xl border border-dashed border-border p-12 text-center">
          <p className="text-muted-foreground">Your cart is empty.</p>
          <Button asChild className="mt-4"><Link to="/center-grove/shop">Browse the store</Link></Button>
        </div>
      ) : (
        <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_380px]">
          <div className="divide-y divide-border rounded-xl border border-border bg-card">
            {items.map(({ product, qty }) => (
              <div key={product.slug} className="flex gap-4 p-4">
                <img
                  src={productImage(product, 200)}
                  alt={product.name}
                  width={96}
                  height={96}
                  loading="lazy"
                  className="h-24 w-24 shrink-0 rounded-md bg-white object-contain p-1"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{product.brand}</div>
                  <Link to="/center-grove/product/$slug" params={{ slug: product.slug }} className="line-clamp-1 text-sm font-medium hover:underline">
                    {product.name}
                  </Link>
                  <div className="mt-1 text-xs font-medium" style={{ color: "var(--community)" }}>
                    +{usd(product.contribution * qty)} community contribution
                  </div>
                  <div className="mt-3 flex items-center gap-3">
                    <div className="flex items-center rounded-md border border-border">
                      <button onClick={() => setQty(product.slug, qty - 1)} className="p-1.5 hover:bg-muted"><Minus className="h-3 w-3" /></button>
                      <span className="w-8 text-center text-xs font-semibold tabular-nums">{qty}</span>
                      <button onClick={() => setQty(product.slug, qty + 1)} className="p-1.5 hover:bg-muted"><Plus className="h-3 w-3" /></button>
                    </div>
                    <button onClick={() => remove(product.slug)} className="text-xs text-muted-foreground hover:text-destructive">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-display text-lg">{usd(product.price * qty)}</div>
                  {qty > 1 && <div className="text-xs text-muted-foreground">{usd(product.price)} ea</div>}
                </div>
              </div>
            ))}
          </div>

          <aside className="space-y-4">
            <ContributionCallout
              amount={contribution}
              fundName={store.fundName}
              designationName={designation.name}
              designationSubtitle={designation.subtitle}
              onEditDesignation={() => setPickerOpen(true)}
            />
            <div className="rounded-xl border border-border bg-card p-5">
              <div className="space-y-2 text-sm">
                <Row label="Subtotal" value={usd(subtotal)} />
                <Row label="Shipping" value={shipping === 0 ? "Free" : usd(shipping)} />
                <Row label="Tax (est.)" value={usd(tax)} />
                <div className="my-2 h-px bg-border" />
                <Row label="Est. community contribution" value={usd(contribution)} accent />
                <div className="my-2 h-px bg-border" />
                <Row label="Total" value={usd(total)} large />
              </div>
              <Button
                size="lg"
                className="mt-5 w-full"
                style={{ background: "var(--brand)", color: "var(--brand-foreground)" }}
                disabled={!ready || gate.step === "wait"}
                onClick={() => {
                  if (gate.step === "sign-in") return void navigate({ to: "/center-grove/sign-in", search: { next: gate.next } });
                  if (gate.step === "choose") {
                    return void navigate({ to: "/center-grove/welcome", search: { prompt: "choose", next: gate.next } });
                  }
                  if (gate.step !== "checkout") return;
                  void navigate({
                    to: "/center-grove/checkout-confirmation",
                    search: { amount: contribution, total },
                  });
                }}
              >
                Checkout
              </Button>
              {ready && !signedIn ? (
                <p className="mt-3 text-center text-sm text-muted-foreground" data-testid="cg-checkout-sign-in-note">
                  {CG_CHECKOUT_SIGN_IN_MESSAGE}
                </p>
              ) : null}
              {signedIn && me.isError ? (
                <p className="mt-3 text-center text-sm text-destructive">
                  We couldn't check your account just now. Please reload the page.
                </p>
              ) : null}
              <p className="mt-3 text-center text-[11px] text-muted-foreground">
                Demo checkout — no payment will be captured.
              </p>
            </div>
          </aside>
        </div>
      )}
      <CGDesignationModal
        open={pickerOpen}
        storeId="center-grove"
        onClose={() => setPickerOpen(false)}
        onConfirm={(d) => {
          void setDesignation(d);
          setPickerOpen(false);
        }}
        title="Edit cart designation"
      />

    </main>
  );
}

function Row({ label, value, large, accent }: { label: string; value: string; large?: boolean; accent?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className={large ? "font-medium" : "text-muted-foreground"}>{label}</span>
      <span
        className={large ? "font-display text-2xl tracking-tight" : "tabular-nums"}
        style={accent ? { color: "var(--community)", fontWeight: 600 } : undefined}
      >
        {value}
      </span>
    </div>
  );
}
