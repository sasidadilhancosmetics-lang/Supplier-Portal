"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

/**
 * Tappable product thumbnail that opens the full photo in a native <dialog>
 * (Esc, the close button, or tapping outside the photo closes it). One dialog
 * per thumb is cheap: it's a native element, not a hydrated Dialog library.
 */
export function ProductPhotoThumb({
  url,
  alt,
  className,
}: {
  url: string | null | undefined;
  alt: string;
  className?: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const box = cn(
    "flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-white sm:size-24",
    className,
  );

  if (!url || failed) {
    return (
      <div className={cn(box, "bg-muted")} aria-hidden="true">
        <span className="px-1 text-center text-xs text-muted-foreground">No photo</span>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`View photo of ${alt}`}
        className={cn(
          box,
          "transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        )}
      >
        {/* Allowlisted Shopify CDN image (see catalogueImageUrl). */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt=""
          width={96}
          height={96}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="size-full object-contain"
        />
      </button>

      <dialog
        ref={dialogRef}
        aria-label={alt}
        onClose={() => setOpen(false)}
        onClick={(event) => {
          // Tap on the backdrop (the dialog itself, not its content) closes.
          if (event.target === event.currentTarget) setOpen(false);
        }}
        className="m-auto max-h-[100dvh] max-w-[100vw] bg-transparent p-0 backdrop:bg-black/85"
      >
        {open ? (
          <div className="relative flex flex-col items-center gap-3 p-4">
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close photo"
              className="absolute end-4 top-4 z-10 inline-flex size-11 items-center justify-center rounded-full bg-background/90 text-xl leading-none text-foreground shadow-md"
            >
              ×
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={url}
              alt={alt}
              referrerPolicy="no-referrer"
              className="max-h-[80dvh] w-auto max-w-[calc(100vw-2rem)] rounded-lg bg-white object-contain"
            />
            <p className="max-w-[calc(100vw-2rem)] text-center text-sm font-medium text-white">
              {alt}
            </p>
          </div>
        ) : null}
      </dialog>
    </>
  );
}
