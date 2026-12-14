"use client";

import { useState } from "react";

/**
 * Lightweight photo thumb for list/board cards.
 * Opens the full image in a new tab instead of mounting a Dialog per row
 * (avoids hydrating @base-ui Dialog on every catalogue/OSF card).
 */
export function ProductPhoto({
  url,
  alt,
  large = false,
  variant = "thumb",
  linkable = true,
}: {
  url?: string;
  alt?: string;
  large?: boolean;
  variant?: "thumb" | "hero";
  /** When false, render a static thumb (avoids stealing clicks from overlay controls). */
  linkable?: boolean;
}) {
  const [failedUrl, setFailedUrl] = useState<string>();
  const isHero = variant === "hero";
  const size = isHero ? 320 : large ? 128 : 56;
  const showImage = Boolean(url && failedUrl !== url);
  const label = alt?.trim() || "Product photo";

  const thumb = (
    <div
      aria-hidden={alt === undefined && !showImage ? true : undefined}
      className={
        isHero
          ? "flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-muted"
          : `flex shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted ${large ? "size-32" : "size-14"}`
      }
    >
      {showImage ? (
        // Direct, allowlisted Shopify CDN image.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={alt ?? ""}
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailedUrl(url)}
          className="size-full object-contain"
        />
      ) : (
        <span className="px-1 text-center text-xs text-muted-foreground">No photo</span>
      )}
    </div>
  );

  if (!linkable || !showImage || !url) return thumb;

  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      aria-label={`View larger ${label}`}
      className={
        isHero
          ? "block w-full focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
          : "rounded-md focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
      }
    >
      {thumb}
    </a>
  );
}
