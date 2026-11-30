"use client";

import { useState } from "react";

export function ProductPhoto({ url, alt, large = false }: {
  url?: string;
  alt?: string;
  large?: boolean;
}) {
  const [failedUrl, setFailedUrl] = useState<string>();
  const size = large ? 128 : 56;

  return (
    <div
      aria-hidden={alt === undefined ? true : undefined}
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted ${large ? "size-32" : "size-14"}`}
    >
      {url && failedUrl !== url ? (
        // Direct, allowlisted Shopify CDN image.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={alt ?? ""}
          width={size}
          height={size}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailedUrl(url)}
          className="size-full object-contain"
        />
      ) : (
        <span className="px-1 text-center text-xs text-muted-foreground">No photo</span>
      )}
    </div>
  );
}
