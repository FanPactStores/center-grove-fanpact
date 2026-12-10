import { useState } from "react";

/**
 * A Pantry Drive product picture from our own stored copy. When there is none
 * (or it fails to load) it shows a neutral tile with the brand name instead.
 */
export function CGDriveProductImage({
  imageUrl,
  brand,
  alt,
  className = "h-14 w-14",
}: {
  imageUrl: string | null;
  brand: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (!imageUrl || failed) {
    return (
      <div
        className={`${className} flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted p-1 text-center text-[10px] font-semibold uppercase leading-tight tracking-wide text-muted-foreground`}
        data-testid="cg-drive-no-image"
      >
        <span className="line-clamp-3 break-words">{brand || "No image"}</span>
      </div>
    );
  }
  return (
    <img
      src={imageUrl}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={`${className} shrink-0 rounded-md border border-border bg-white object-contain`}
    />
  );
}
