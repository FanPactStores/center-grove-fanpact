import { Link, createFileRoute, redirect, type ErrorComponentProps } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  CGAccountProblem,
  CGCard,
  CGNotice,
  CGPageShell,
  cgButtonStyle,
} from "@/components/fanpact/CGAccountUI";
import { CGDriveProductEditor } from "@/components/fanpact/CGDriveProductEditor";
import { CGDriveProductImage } from "@/components/fanpact/CGDriveProductImage";
import { cgMyAdminRoleQuery } from "@/lib/cg-account-queries";
import { matchesDriveSearch, parseDriveCsv, type CGDriveCsvResult } from "@/lib/cg-drive-products";
import { cgReplaceDriveProducts } from "@/lib/cg-drive-products.functions";
import { cgDriveProductsQuery } from "@/lib/cg-drive-queries";

type DriveSearch = { q?: string; noImage?: boolean };

export const Route = createFileRoute("/center-grove/_authed/admin/drive-products")({
  validateSearch: (search: Record<string, unknown>): DriveSearch => {
    const q = search["q"];
    const noImage = search["noImage"];
    return {
      ...(typeof q === "string" && q !== "" ? { q: q.slice(0, 80) } : {}),
      ...(noImage === true || noImage === "true" ? { noImage: true } : {}),
    };
  },
  head: () => ({
    meta: [
      { title: "Pantry Drive products — Center Grove × FanPact" },
      { name: "description", content: "Program admin view of the Pantry Drive catalog." },
      { name: "robots", content: "noindex" },
    ],
  }),
  // Page-level check only; the server function checks the admin role again itself.
  beforeLoad: async ({ context }) => {
    const isAdmin = await context.queryClient.fetchQuery(cgMyAdminRoleQuery(context.userId));
    if (!isAdmin) throw redirect({ to: "/center-grove/account" });
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(cgDriveProductsQuery),
  errorComponent: DriveProductsError,
  notFoundComponent: DriveProductsNotFound,
  component: DriveProductsPage,
});

function DriveProductsError({ error }: ErrorComponentProps) {
  return (
    <CGAccountProblem
      message={error instanceof Error && error.message ? error.message : "Please try again."}
    />
  );
}

function DriveProductsNotFound() {
  return <CGAccountProblem message="We couldn't find that page." />;
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function DriveProductsPage() {
  const { data: products } = useSuspenseQuery(cgDriveProductsQuery);
  // The URL keeps the filters shareable; typing reads local state so it never waits on navigation.
  const initial = Route.useSearch();
  const [q, setQ] = useState(initial.q ?? "");
  const [noImage, setNoImage] = useState(initial.noImage ?? false);
  const navigate = Route.useNavigate();
  const [editing, setEditing] = useState<string | null>(null);

  const withoutImage = useMemo(() => products.filter((p) => !p.image_url).length, [products]);
  const shown = useMemo(
    () => products.filter((p) => (!noImage || !p.image_url) && matchesDriveSearch(p, q)),
    [products, q, noImage],
  );

  const setSearch = (next: DriveSearch) => {
    setQ(next.q ?? "");
    setNoImage(next.noImage ?? false);
    void navigate({
      to: ".",
      search: {
        ...(next.q ? { q: next.q } : {}),
        ...(next.noImage ? { noImage: true } : {}),
      },
      replace: true,
    });
  };

  return (
    <CGPageShell
      width="max-w-5xl"
      eyebrow="Program admin"
      title="Pantry Drive products"
      intro="The Pantry Drive catalog. These products appear only in the Pantry Drive checklist, never in the everyday shop."
    >
      <CGCard>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="cg-drive-search">Search the catalog</Label>
            <Input
              id="cg-drive-search"
              type="search"
              value={q}
              placeholder="Brand, product, category, UPC or product ID"
              onChange={(e) => setSearch({ q: e.target.value, noImage })}
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={noImage}
              onChange={(e) => setSearch({ q, noImage: e.target.checked })}
            />
            Only products without an image
          </label>
        </div>
        <p className="mt-4 text-sm text-muted-foreground" data-testid="cg-drive-summary">
          {products.length} products · {withoutImage} without an image · showing {shown.length}
        </p>

        {shown.length === 0 ? (
          <p className="mt-6 text-sm text-muted-foreground">
            {products.length === 0 ? "The catalog is empty. Upload a CSV below." : "No products match."}
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-border">
            {shown.map((p) => (
              <li key={p.product_id} className="space-y-3 py-3">
                <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
                  <CGDriveProductImage imageUrl={p.image_url} brand={p.brand} alt={`${p.brand} ${p.product_name}`} />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">
                      {p.brand} · {p.product_name}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {p.product_id} · {p.unit_size} · {p.drive_section} › {p.drive_subcategory} › {p.drive_segment}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      {p.is_recommended_pick ? <span className="font-semibold text-foreground">Recommended pick</span> : null}
                      {!p.image_url ? <span className="font-semibold text-foreground">No image</span> : null}
                      {!p.active ? <span className="font-semibold text-foreground">Inactive</span> : null}
                      {p.price_status !== "Active" ? <span>{p.price_status}</span> : null}
                      <span>Min {p.min_qty}</span>
                      <span>{p.gallery_urls.length} {p.gallery_urls.length === 1 ? "photo" : "photos"}</span>
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-sm">
                    <div className="font-semibold">{usd.format(p.fanpact_price)}</div>
                    <div className="text-xs text-muted-foreground">
                      {usd.format(p.contribution_per_unit)} contribution
                    </div>
                    <button
                      type="button"
                      aria-expanded={editing === p.product_id}
                      aria-label={`Edit ${p.brand} ${p.product_name}`}
                      className="mt-1 text-xs font-semibold underline"
                      onClick={() => setEditing((cur) => (cur === p.product_id ? null : p.product_id))}
                    >
                      {editing === p.product_id ? "Close" : "Edit"}
                    </button>
                  </div>
                </div>
                {editing === p.product_id ? <CGDriveProductEditor product={p} /> : null}
              </li>
            ))}
          </ul>
        )}
      </CGCard>

      <ReplaceCatalog currentCount={products.length} />

      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <Link to="/center-grove/admin/approvals" className="text-sm font-semibold underline">
          Review pending children
        </Link>
        <Link to="/center-grove/account" className="text-sm font-semibold underline">
          Back to my account
        </Link>
      </div>
    </CGPageShell>
  );
}

function ReplaceCatalog({ currentCount }: { currentCount: number }) {
  const queryClient = useQueryClient();
  const replace = useServerFn(cgReplaceDriveProducts);
  const [file, setFile] = useState<{ name: string; csv: string; parsed: CGDriveCsvResult } | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState<number | null>(null);

  const mutation = useMutation({
    mutationFn: (csv: string) => replace({ data: { csv } }),
    onMutate: () => {
      setErrors([]);
      setSaved(null);
    },
    onError: (e) =>
      setErrors([e instanceof Error && e.message ? e.message : "Something went wrong. Nothing was changed."]),
    onSuccess: async (result) => {
      if (!result.ok) {
        setErrors(result.reason === "invalid" ? result.errors : ["This page is for program admins only."]);
        return;
      }
      setSaved(result.count);
      setFile(null);
      setInputKey((k) => k + 1);
      await queryClient.invalidateQueries({ queryKey: ["cg", "drive-products"] });
    },
  });

  const onPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    setErrors([]);
    setSaved(null);
    if (!picked) {
      setFile(null);
      return;
    }
    const csv = await picked.text();
    setFile({ name: picked.name, csv, parsed: parseDriveCsv(csv) });
  };

  const ready = file?.parsed.ok === true ? file.parsed.products.length : null;
  const problems = file && !file.parsed.ok ? file.parsed.errors : errors;

  return (
    <CGCard title="Replace the catalog">
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Upload a CSV with the same columns as the current product file (including units_per_case and
          case_price). It replaces every product in the catalog. Products whose link is unchanged keep
          their photos, minimum quantity and case setting.
        </p>
        <div className="space-y-1.5">
          <Label htmlFor="cg-drive-csv">CSV file</Label>
          <Input key={inputKey} id="cg-drive-csv" type="file" accept=".csv,text/csv" onChange={onPick} />
        </div>
        {problems.length > 0 ? (
          <CGNotice tone="error">
            <p className="font-semibold">Nothing was changed. Please fix the file and try again.</p>
            <ul className="mt-1 list-disc pl-5">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </CGNotice>
        ) : null}
        {saved !== null ? (
          <CGNotice tone="success">The catalog now has {saved} products.</CGNotice>
        ) : null}
        {file && ready !== null ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 text-sm">
              <span className="font-semibold">{file.name}</span>: {ready} products ready. This replaces the{" "}
              {currentCount} products in the catalog now.
            </p>
            <Button
              style={cgButtonStyle}
              disabled={mutation.isPending}
              onClick={() => mutation.mutate(file.csv)}
            >
              {mutation.isPending ? "Replacing…" : `Replace catalog with ${ready} products`}
            </Button>
          </div>
        ) : null}
      </div>
    </CGCard>
  );
}
