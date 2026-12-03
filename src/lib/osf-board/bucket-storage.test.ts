import { describe, expect, it } from "vitest";

import {
  mergeOsfBoardBucketItems,
  OSF_BOARD_BUCKET_MAX_ITEMS,
  osfBoardBucketStorageKey,
  parseOsfBoardBucket,
  serializeOsfBoardBucket,
  type OsfBoardBucketItem,
} from "./bucket-storage";

const sample = (id: string, overrides: Partial<OsfBoardBucketItem> = {}): OsfBoardBucketItem => ({
  workingItemId: id,
  sku: `SKU-${id}`,
  name: `Name ${id}`,
  brandName: "Brand",
  reorderQty: "10",
  productId: `prod-${id}`,
  lines: [],
  ...overrides,
});

describe("osfBoardBucketStorageKey", () => {
  it("scopes by company id", () => {
    expect(osfBoardBucketStorageKey("co_1")).toBe("osf-board-bucket:v2:co_1");
  });

  it("falls back when company id is blank", () => {
    expect(osfBoardBucketStorageKey("  ")).toBe("osf-board-bucket:v2:default");
  });
});

describe("parseOsfBoardBucket / serializeOsfBoardBucket", () => {
  it("round-trips valid items and drops invalid rows", () => {
    const items = [sample("a"), sample("b")];
    const raw = serializeOsfBoardBucket([
      ...items,
      { workingItemId: "", sku: "x", name: "y", brandName: "z", reorderQty: "1", productId: null, lines: [] },
    ] as OsfBoardBucketItem[]);
    expect(parseOsfBoardBucket(raw)).toEqual(items);
  });

  it("returns empty for null, invalid JSON, or non-array", () => {
    expect(parseOsfBoardBucket(null)).toEqual([]);
    expect(parseOsfBoardBucket("{")).toEqual([]);
    expect(parseOsfBoardBucket("{}")).toEqual([]);
  });

  it("de-duplicates by workingItemId keeping the last entry", () => {
    const raw = serializeOsfBoardBucket([
      sample("a", { name: "First" }),
      sample("a", { name: "Second" }),
    ]);
    expect(parseOsfBoardBucket(raw)).toEqual([sample("a", { name: "Second" })]);
  });

  it("caps at max items", () => {
    const many = Array.from({ length: OSF_BOARD_BUCKET_MAX_ITEMS + 5 }, (_, i) =>
      sample(`id-${i}`),
    );
    expect(parseOsfBoardBucket(serializeOsfBoardBucket(many))).toHaveLength(
      OSF_BOARD_BUCKET_MAX_ITEMS,
    );
  });

  it("accepts legacy rows without lines", () => {
    const raw = JSON.stringify([
      {
        workingItemId: "a",
        sku: "SKU-a",
        name: "Name a",
        brandName: "Brand",
        reorderQty: "10",
        productId: "prod-a",
      },
    ]);
    expect(parseOsfBoardBucket(raw)).toEqual([sample("a")]);
  });

  it("keeps supplier lines when unitPrice/pricedAt are missing", () => {
    const raw = JSON.stringify([
      {
        workingItemId: "a",
        sku: "SKU-a",
        name: "Name a",
        brandName: "Brand",
        reorderQty: "10",
        productId: "prod-a",
        lines: [
          {
            supplierId: "s1",
            supplierName: "Buddy Store",
            quantity: "58",
          },
        ],
      },
    ]);
    expect(parseOsfBoardBucket(raw)).toEqual([
      sample("a", {
        lines: [
          {
            supplierId: "s1",
            supplierName: "Buddy Store",
            quantity: "58",
            unitPrice: null,
            pricedAt: null,
          },
        ],
      }),
    ]);
  });
});

describe("mergeOsfBoardBucketItems", () => {
  it("adds new items and merges supplier lines on existing ones", () => {
    const result = mergeOsfBoardBucketItems(
      [
        sample("a", {
          lines: [
            {
              supplierId: "s1",
              supplierName: "One",
              quantity: "2",
              unitPrice: null,
              pricedAt: null,
            },
          ],
        }),
      ],
      [
        sample("a", {
          name: "New",
          lines: [
            {
              supplierId: "s2",
              supplierName: "Two",
              quantity: "5",
              unitPrice: "10",
              pricedAt: null,
            },
          ],
        }),
        sample("b"),
      ],
    );
    expect(result.added).toBe(1);
    expect(result.skipped).toBe(0);
    expect(result.items.find((row) => row.workingItemId === "a")?.lines).toHaveLength(2);
    expect(result.items.find((row) => row.workingItemId === "b")).toEqual(sample("b"));
  });

  it("skips overflow beyond max items", () => {
    const existing = Array.from({ length: OSF_BOARD_BUCKET_MAX_ITEMS }, (_, i) =>
      sample(`id-${i}`),
    );
    const result = mergeOsfBoardBucketItems(existing, [sample("overflow")]);
    expect(result.added).toBe(0);
    expect(result.skipped).toBe(1);
    expect(result.items).toHaveLength(OSF_BOARD_BUCKET_MAX_ITEMS);
  });
});
