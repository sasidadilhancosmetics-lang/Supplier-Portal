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
  ...overrides,
});

describe("osfBoardBucketStorageKey", () => {
  it("scopes by company id", () => {
    expect(osfBoardBucketStorageKey("co_1")).toBe("osf-board-bucket:v1:co_1");
  });

  it("falls back when company id is blank", () => {
    expect(osfBoardBucketStorageKey("  ")).toBe("osf-board-bucket:v1:default");
  });
});

describe("parseOsfBoardBucket / serializeOsfBoardBucket", () => {
  it("round-trips valid items and drops invalid rows", () => {
    const items = [sample("a"), sample("b")];
    const raw = serializeOsfBoardBucket([
      ...items,
      { workingItemId: "", sku: "x", name: "y", brandName: "z", reorderQty: "1", productId: null },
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
});

describe("mergeOsfBoardBucketItems", () => {
  it("adds new items and refreshes existing ones", () => {
    const result = mergeOsfBoardBucketItems(
      [sample("a", { name: "Old" })],
      [sample("a", { name: "New" }), sample("b")],
    );
    expect(result.added).toBe(1);
    expect(result.skipped).toBe(0);
    expect(result.items).toEqual([sample("a", { name: "New" }), sample("b")]);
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
