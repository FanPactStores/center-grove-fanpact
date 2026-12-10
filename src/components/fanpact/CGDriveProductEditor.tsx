import { useState, type ChangeEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { CGDriveCatalogProduct } from "@/lib/cg-drive-products";
import { cgUpdateDriveProduct, cgUploadDriveImage } from "@/lib/cg-drive-products.functions";
import { CGNotice } from "./CGAccountUI";

const REASONS: Record<string, string> = {
  "not-admin": "This page is for program admins only.",
  "not-found": "That product is no longer in the catalog.",
  "not-a-stored-photo": "That photo isn't one of this product's stored photos.",
  "wrong-type": "Please choose a JPG, PNG or WebP image.",
  "too-large": "That image is too large. The limit is 5 MB.",
};

/** Admin controls for one Pantry Drive product: minimum quantity, the case offer and its photos. */
export function CGDriveProductEditor({ product }: { product: CGDriveCatalogProduct }) {
  const queryClient = useQueryClient();
  const updateProduct = useServerFn(cgUpdateDriveProduct);
  const uploadImage = useServerFn(cgUploadDriveImage);
  const [minQty, setMinQty] = useState(String(product.min_qty));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const id = product.product_id;

  const done = async (result: { ok: true } | { ok: false; reason: string }, message: string) => {
    if (!result.ok) {
      setError(REASONS[result.reason] ?? "Something went wrong. Nothing was changed.");
      return;
    }
    setSaved(message);
    await queryClient.invalidateQueries({ queryKey: ["cg", "drive-products"] });
  };
  const begin = () => {
    setError(null);
    setSaved(null);
  };
  const failed = (e: unknown) =>
    setError(e instanceof Error && e.message ? e.message : "Something went wrong. Nothing was changed.");

  const update = useMutation({
    mutationFn: (input: { change: { minQty?: number; caseOptionEnabled?: boolean; mainImage?: string }; message: string }) =>
      updateProduct({ data: { productId: id, ...input.change } }),
    onMutate: begin,
    onError: failed,
    onSuccess: (result, input) => done(result, input.message),
  });

  const upload = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.set("productId", id);
      form.set("file", file);
      return uploadImage({ data: form });
    },
    onMutate: begin,
    onError: failed,
    onSuccess: (result) => {
      setInputKey((k) => k + 1);
      return done(result, "Image uploaded and set as the main image.");
    },
  });

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) upload.mutate(file);
  };

  const busy = update.isPending || upload.isPending;
  const parsedMin = Number(minQty);
  const minValid = Number.isInteger(parsedMin) && parsedMin >= 1 && parsedMin <= 99;
  const hasCase = product.units_per_case >= 2 && product.units_per_case <= 24;
  const photos = product.gallery_urls;

  return (
    <div className="space-y-4 rounded-xl border border-border bg-background p-4" data-testid="cg-drive-editor">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`cg-min-${id}`}>Minimum quantity</Label>
          <div className="flex items-center gap-2">
            <Input
              id={`cg-min-${id}`}
              type="number"
              inputMode="numeric"
              min={1}
              max={99}
              className="w-24"
              value={minQty}
              onChange={(e) => setMinQty(e.target.value)}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={busy || !minValid || parsedMin === product.min_qty}
              onClick={() =>
                update.mutate({ change: { minQty: parsedMin }, message: `Minimum quantity is now ${parsedMin}.` })
              }
            >
              Save minimum
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">Families can never order fewer than this.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`cg-case-${id}`}>Full-case offer</Label>
          {hasCase ? (
            <div className="flex items-center gap-3">
              <Switch
                id={`cg-case-${id}`}
                checked={product.case_option_enabled}
                disabled={busy}
                onCheckedChange={(checked) =>
                  update.mutate({
                    change: { caseOptionEnabled: checked },
                    message: checked ? "The full-case offer is on." : "The full-case offer is off.",
                  })
                }
              />
              <span className="text-sm">
                Case of {product.units_per_case} · ${product.case_price.toFixed(2)}
              </span>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Not offered: a case is {product.units_per_case} {product.units_per_case === 1 ? "unit" : "units"} (only
              cases of 2 to 24 are offered).
            </p>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <div className="text-sm font-semibold">Photos</div>
        {photos.length > 0 ? (
          <ul className="flex flex-wrap gap-3">
            {photos.map((url, i) => {
              const isMain = url === product.image_url;
              return (
                <li key={url}>
                  <button
                    type="button"
                    disabled={busy || isMain}
                    aria-pressed={isMain}
                    aria-label={isMain ? `Photo ${i + 1}, main image` : `Make photo ${i + 1} the main image`}
                    onClick={() => update.mutate({ change: { mainImage: url }, message: "Main image changed." })}
                    className="block rounded-lg border-2 p-0.5"
                    style={{ borderColor: isMain ? "var(--brand-accent)" : "var(--border)" }}
                  >
                    <img
                      src={url}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      width={96}
                      height={96}
                      className="h-24 w-24 rounded-md bg-white object-contain"
                    />
                    <span className="block py-0.5 text-center text-[11px] font-semibold">
                      {isMain ? "Main image" : "Make main"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No stored photos yet.</p>
        )}
        <div className="space-y-1.5">
          <Label htmlFor={`cg-upload-${id}`}>Upload image</Label>
          <Input
            key={inputKey}
            id={`cg-upload-${id}`}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={onPick}
          />
          <p className="text-xs text-muted-foreground">
            JPG, PNG or WebP, up to 5 MB. The uploaded image becomes the main image everywhere in the drive.
          </p>
        </div>
      </div>

      {upload.isPending ? <p className="text-sm text-muted-foreground">Uploading…</p> : null}
      {error ? <CGNotice tone="error">{error}</CGNotice> : null}
      {saved ? <CGNotice tone="success">{saved}</CGNotice> : null}
    </div>
  );
}
