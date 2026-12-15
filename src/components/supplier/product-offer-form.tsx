"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";

import {
  searchOfferCatalogueAction,
  submitProductOfferAction,
  type SubmitOfferActionState,
} from "@/app/supplier/offers/actions";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type CatalogueProduct = {
  productId: string;
  sku: string;
  title: string;
  brand: string;
  imageUrl: string | null;
  unitPrice: string | null;
};

type DraftLine =
  | {
      key: string;
      kind: "catalogue";
      productId: string;
      title: string;
      brand: string;
      quantity: string;
      unitPrice: string;
      deliveryImmediate: boolean;
      availableDate: string;
    }
  | {
      key: string;
      kind: "new";
      proposedName: string;
      proposedBrandName: string;
      proposedBarcode: string;
      quantity: string;
      unitPrice: string;
      deliveryImmediate: boolean;
      availableDate: string;
      mediaBase64: string | null;
      mediaContentType: string | null;
      mediaPreview: string | null;
    };

const initialState: SubmitOfferActionState = { error: null };

function fileToBase64(file: File): Promise<{ base64: string; contentType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const match = /^data:([^;]+);base64,(.+)$/.exec(result);
      if (!match) {
        reject(new Error("Could not read photo."));
        return;
      }
      resolve({ contentType: match[1], base64: match[2] });
    };
    reader.onerror = () => reject(new Error("Could not read photo."));
    reader.readAsDataURL(file);
  });
}

export function ProductOfferForm({
  catalogueProducts,
  brands,
}: {
  catalogueProducts: CatalogueProduct[];
  /** Brand names assigned to this supplier. */
  brands: string[];
}) {
  const [state, formAction, pending] = useActionState(
    submitProductOfferAction,
    initialState,
  );
  const [mode, setMode] = useState<"catalogue" | "new">("catalogue");
  const [selectedProduct, setSelectedProduct] = useState<CatalogueProduct | null>(null);
  const [brandFilter, setBrandFilter] = useState("");
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<CatalogueProduct[]>(catalogueProducts);
  const firstSearch = useRef(true);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [qty, setQty] = useState("");
  const [price, setPrice] = useState("");
  const [immediate, setImmediate] = useState(true);
  const [date, setDate] = useState("");
  const [newName, setNewName] = useState("");
  const [newBrand, setNewBrand] = useState("");
  const [newBarcode, setNewBarcode] = useState("");
  const [mediaBase64, setMediaBase64] = useState<string | null>(null);
  const [mediaContentType, setMediaContentType] = useState<string | null>(null);
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  // Filter as the supplier types (letter by letter), within the chosen assigned brand.
  useEffect(() => {
    if (firstSearch.current) {
      firstSearch.current = false;
      if (!search && !brandFilter) return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void searchOfferCatalogueAction(search, brandFilter).then((rows) => {
        if (!cancelled) setResults(rows);
      });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search, brandFilter]);

  const linesJson = useMemo(
    () =>
      JSON.stringify(
        lines.map((line) => {
          if (line.kind === "catalogue") {
            return {
              kind: "catalogue",
              productId: line.productId,
              quantity: line.quantity,
              unitPrice: line.unitPrice,
              currencyCode: "LKR",
              deliveryImmediate: line.deliveryImmediate,
              availableDate: line.deliveryImmediate ? null : line.availableDate,
            };
          }
          return {
            kind: "new",
            proposedName: line.proposedName,
            proposedBrandName: line.proposedBrandName,
            proposedBarcode: line.proposedBarcode,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            currencyCode: "LKR",
            deliveryImmediate: line.deliveryImmediate,
            availableDate: line.deliveryImmediate ? null : line.availableDate,
            media: line.mediaBase64
              ? {
                  contentType: line.mediaContentType,
                  base64: line.mediaBase64,
                }
              : undefined,
          };
        }),
      ),
    [lines],
  );

  const handleAddCatalogue = () => {
    setLocalError(null);
    if (!selectedProduct) {
      setLocalError("Choose a catalogue item.");
      return;
    }
    if (!qty.trim() || !price.trim()) {
      setLocalError("Enter quantity and price.");
      return;
    }
    if (!immediate && !date) {
      setLocalError("Choose Immediate or a delivery date.");
      return;
    }
    setLines((prev) => [
      ...prev,
      {
        key: `c-${selectedProduct.productId}-${prev.length}`,
        kind: "catalogue",
        productId: selectedProduct.productId,
        title: selectedProduct.title,
        brand: selectedProduct.brand,
        quantity: qty.trim(),
        unitPrice: price.trim(),
        deliveryImmediate: immediate,
        availableDate: date,
      },
    ]);
  };

  const handleAddNew = () => {
    setLocalError(null);
    if (!newName.trim() || !newBrand.trim() || !newBarcode.trim()) {
      setLocalError("Enter a title, brand and barcode for the new item.");
      return;
    }
    if (!mediaBase64 || !mediaContentType) {
      setLocalError("Attach a photo for the new item.");
      return;
    }
    if (!qty.trim() || !price.trim()) {
      setLocalError("Enter quantity and price.");
      return;
    }
    if (!immediate && !date) {
      setLocalError("Choose Immediate or a delivery date.");
      return;
    }
    setLines((prev) => [
      ...prev,
      {
        key: `n-${prev.length}-${newName}`,
        kind: "new",
        proposedName: newName.trim(),
        proposedBrandName: newBrand.trim(),
        proposedBarcode: newBarcode.trim(),
        quantity: qty.trim(),
        unitPrice: price.trim(),
        deliveryImmediate: immediate,
        availableDate: date,
        mediaBase64,
        mediaContentType,
        mediaPreview,
      },
    ]);
    setNewName("");
    setNewBarcode("");
    setMediaBase64(null);
    setMediaContentType(null);
    setMediaPreview(null);
  };

  const handlePhoto = async (file: File | null) => {
    setLocalError(null);
    if (!file) return;
    if (file.size > 500 * 1024) {
      setLocalError("Photo must be under 500KB.");
      return;
    }
    try {
      const encoded = await fileToBase64(file);
      setMediaBase64(encoded.base64);
      setMediaContentType(encoded.contentType);
      setMediaPreview(`data:${encoded.contentType};base64,${encoded.base64}`);
    } catch {
      setLocalError("Could not read that photo.");
    }
  };

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="linesJson" value={linesJson} />

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Offer item type">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "catalogue"}
          onClick={() => setMode("catalogue")}
          className={cn(
            buttonVariants({
              variant: mode === "catalogue" ? "default" : "outline",
              className: "min-h-11",
            }),
          )}
        >
          Catalogue item
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "new"}
          onClick={() => setMode("new")}
          className={cn(
            buttonVariants({
              variant: mode === "new" ? "default" : "outline",
              className: "min-h-11",
            }),
          )}
        >
          New item
        </button>
      </div>

      <div className="space-y-4 rounded-xl border bg-card p-4">
        {mode === "catalogue" ? (
          <>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Brand</span>
              <select
                value={brandFilter}
                onChange={(event) => setBrandFilter(event.target.value)}
                className="min-h-11 rounded-md border bg-background px-3"
              >
                <option value="">{brands.length ? "All my brands" : "No brands assigned yet"}</option>
                {brands.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Search</span>
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Type part of a brand, item name, SKU or barcode"
                autoComplete="off"
                className="min-h-11 rounded-md border bg-background px-3"
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Item</span>
              <select
                value={selectedProduct?.productId ?? ""}
                onChange={(event) => {
                  const next =
                    results.find((row) => row.productId === event.target.value) ?? null;
                  setSelectedProduct(next);
                  setPrice(next?.unitPrice ?? "");
                  if (next && !qty.trim()) setQty("1");
                }}
                className="min-h-11 rounded-md border bg-background px-3"
              >
                <option value="">
                  {results.length ? "Choose an item" : "No matching items"}
                </option>
                {selectedProduct && !results.some((r) => r.productId === selectedProduct.productId) ? (
                  <option value={selectedProduct.productId}>
                    {selectedProduct.brand} · {selectedProduct.title}
                  </option>
                ) : null}
                {results.map((row) => (
                  <option key={row.productId} value={row.productId}>
                    {row.brand} · {row.title}
                  </option>
                ))}
              </select>
            </label>
            {selectedProduct?.imageUrl ? (
              // Catalogue CDN photo — company prices never shown here.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={selectedProduct.imageUrl}
                alt={selectedProduct.title}
                className="h-32 w-32 rounded-md object-cover"
              />
            ) : null}
          </>
        ) : (
          <>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Title</span>
              <input
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                className="min-h-11 rounded-md border bg-background px-3"
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Brand</span>
              <input
                value={newBrand}
                onChange={(event) => setNewBrand(event.target.value)}
                maxLength={100}
                className="min-h-11 rounded-md border bg-background px-3"
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Barcode</span>
              <input
                value={newBarcode}
                onChange={(event) => setNewBarcode(event.target.value)}
                inputMode="numeric"
                maxLength={32}
                className="min-h-11 rounded-md border bg-background px-3 tabular-nums"
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Photo</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/*"
                capture="environment"
                onChange={(event) => {
                  void handlePhoto(event.target.files?.[0] ?? null);
                }}
                className="min-h-11 text-sm"
              />
            </label>
            {mediaPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={mediaPreview}
                alt="New item preview"
                className="h-32 w-32 rounded-md object-cover"
              />
            ) : null}
          </>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">
            <span className="font-medium">Qty</span>
            <input
              value={qty}
              onChange={(event) => setQty(event.target.value)}
              inputMode="decimal"
              className="min-h-11 rounded-md border bg-background px-3 tabular-nums"
            />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="font-medium">Price (LKR)</span>
            <input
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              inputMode="decimal"
              className="min-h-11 rounded-md border bg-background px-3 tabular-nums"
            />
          </label>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Delivery</legend>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="radio"
              checked={immediate}
              onChange={() => setImmediate(true)}
            />
            Immediate
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="radio"
              checked={!immediate}
              onChange={() => setImmediate(false)}
            />
            Date
          </label>
          {!immediate ? (
            <input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="min-h-11 rounded-md border bg-background px-3"
            />
          ) : null}
        </fieldset>

        <button
          type="button"
          onClick={mode === "catalogue" ? handleAddCatalogue : handleAddNew}
          className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
        >
          Add to offer
        </button>
      </div>

      {lines.length ? (
        <ul className="flex flex-col gap-3">
          {lines.map((line) => (
            <li key={line.key} className="rounded-xl border bg-card p-4 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="font-medium">
                    {line.kind === "catalogue" ? line.title : line.proposedName}
                  </p>
                  {line.kind === "new" ? (
                    <p className="text-muted-foreground">
                      {line.proposedBrandName} · Barcode {line.proposedBarcode}
                    </p>
                  ) : null}
                  <p className="text-muted-foreground">
                    Qty {line.quantity} · LKR {line.unitPrice} ·{" "}
                    {line.deliveryImmediate ? "Immediate" : line.availableDate}
                  </p>
                </div>
                <button
                  type="button"
                  className={cn(
                    buttonVariants({
                      variant: "outline",
                      className: "min-h-11",
                    }),
                  )}
                  onClick={() =>
                    setLines((prev) => prev.filter((row) => row.key !== line.key))
                  }
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground" role="status">
          Add catalogue items or a new item with photo, then send.
        </p>
      )}

      <label className="grid gap-1 text-sm">
        <span className="font-medium">Notes (optional)</span>
        <textarea
          name="notes"
          rows={3}
          className="rounded-md border bg-background px-3 py-2"
        />
      </label>

      {localError || state.error ? (
        <p role="alert" className="text-sm text-destructive">
          {localError ?? state.error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending || lines.length === 0}
        aria-busy={pending || undefined}
        className={cn(buttonVariants({ className: "min-h-11" }))}
      >
        {pending ? "Sending…" : "Send offer to company"}
      </button>
    </form>
  );
}
