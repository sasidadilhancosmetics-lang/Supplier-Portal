import assert from "node:assert/strict";
import test from "node:test";

import { inspectCatalogueExport, sendCatalogueBatches } from "./import-cosmo-catalogue.mjs";

const item = (id) => ({ cosmoProductItemId: `item-${id}`, sku: `SKU-${id}`, name: "Product", brand: "Brand", prices: { standard: "15.00" } });
const page = (items, next = null, cosmoCompanyId = "cosmo-company") => ({
  payload: { contractVersion: "cosmo-company-catalogue.v1", cosmoCompanyId, observedAt: "2026-11-30T06:00:00.000Z", items },
  next,
  skipped: [],
});

test("validates the whole export and splits it into bounded, replayable Portal batches", () => {
  const first = page(Array.from({ length: 12 }, (_, index) => item(index)), "SKU-11");
  first.skipped.push({ sku: "CONFLICT", reason: "AMBIGUOUS_SKU" });
  const result = inspectCatalogueExport({ pages: [first, page([item(13)])] });
  assert.equal(result.itemCount, 13);
  assert.equal(result.skippedCount, 1);
  assert.deepEqual(result.payloads.map(({ items, observedAt }) => [items.length, observedAt]), [
    [10, first.payload.observedAt], [2, first.payload.observedAt], [1, first.payload.observedAt],
  ]);
});

test("refuses incomplete exports, mixed companies, and repeated items before sending", () => {
  const first = page([item(1)], "SKU-1");
  assert.throws(() => inspectCatalogueExport({ pages: [first] }), /incomplete/);
  assert.throws(() => inspectCatalogueExport({ pages: [first, page([item(2)], null, "other")] }), /Invalid/);
  assert.throws(() => inspectCatalogueExport({ pages: [first, page([item(1)])] }), /repeats a SKU/);
});

test("accepts optional Admin stock on catalogue items", () => {
  const withStock = item(1);
  withStock.stock = { onHand: "42", observedAt: "2026-11-30T06:00:00.000Z" };
  const result = inspectCatalogueExport({ pages: [page([withStock])] });
  assert.equal(result.itemCount, 1);
  assert.equal(result.payloads[0].items[0].stock.onHand, "42");
});

test("pins the development endpoint and stops after the first failed batch", async () => {
  const marked = "fixture-credential";
  let calls = 0;
  await assert.rejects(
    sendCatalogueBatches([page([item(1)]).payload, page([item(2)]).payload], marked, async (url, request) => {
      calls++;
      assert.equal(new URL(url).origin, "https://supplier-portal-bi7h.vercel.app");
      assert.equal(request.redirect, "error");
      assert.equal(request.headers.Authorization, `Bearer ${marked}`);
      return new Response(null, { status: 409 });
    }),
    (error) => /Batch 1 stopped with HTTP 409/.test(error.message) && !error.message.includes(marked),
  );
  assert.equal(calls, 1);
});
