"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useState } from "react";

export function ProductPhoto({
  url,
  alt,
  large = false,
  variant = "thumb",
}: {
  url?: string;
  alt?: string;
  large?: boolean;
  variant?: "thumb" | "hero";
}) {
  const [failedUrl, setFailedUrl] = useState<string>();
  const [open, setOpen] = useState(false);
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
          referrerPolicy="no-referrer"
          onError={() => setFailedUrl(url)}
          className="size-full object-contain"
        />
      ) : (
        <span className="px-1 text-center text-xs text-muted-foreground">No photo</span>
      )}
    </div>
  );

  if (!showImage) return thumb;

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        type="button"
        aria-label={`View larger ${label}`}
        className={
          isHero
            ? "block w-full focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
            : "rounded-md focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
        }
      >
        {thumb}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-background/90 backdrop-blur-sm" />
        <Dialog.Popup className="fixed inset-0 z-50 flex items-center justify-center p-4 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
          <Dialog.Title className="sr-only">{label}</Dialog.Title>
          <Dialog.Close
            type="button"
            aria-label="Close photo"
            className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border bg-background text-sm focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
          >
            Close
          </Dialog.Close>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt={alt ?? ""}
            referrerPolicy="no-referrer"
            className="max-h-[min(90dvh,900px)] max-w-full object-contain"
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
