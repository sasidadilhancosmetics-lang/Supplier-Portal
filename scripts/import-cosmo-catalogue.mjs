import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const version = "cosmo-company-catalogue.v1";
const endpoint = "https://supplier-portal-bi7h.vercel.app/api/integrations/cosmo/v1/company-catalogue";
const portalBatchSize = 10;
const price = /^\d{1,16}(\.\d{1,2})?$/;
const stockQty = /^\d{1,14}(\.\d{1,4})?$/;
const shopifyId = /^[1-9][0-9]{0,29}$/;
const priceKeys = new Set(["standard", "ogf", "gcc", "discount", "compareAt"]);
const stockKeys = new Set(["onHand", "observedAt"]);
const snapshotKeys = new Set(["contractVersion", "cosmoCompanyId", "observedAt", "items"]);
const itemKeys = new Set(["cosmoProductItemId", "sku", "name", "brand", "prices", "stock", "photo"]);
const photoKeys = new Set(["locationId", "storeHostname", "shopifyProductId", "shopifyVariantId", "imageUrl"]);

function text(value, max) {
  return typeof value === "string" && value.length > 0 && value.length <= max && value === value.trim();
}

function knownKeys(value, keys) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).every((key) => keys.has(key));
}

function validPhoto(photo) {
  if (photo === undefined) return true;
  if (!knownKeys(photo, photoKeys) || !text(photo.imageUrl, 2000)) return false;
  let url;
  try { url = new URL(photo.imageUrl); } catch { return false; }
  return url.protocol === "https:" && url.hostname === "cdn.shopify.com" &&
    !url.username && !url.password && !url.port && !url.hash &&
    text(photo.locationId, 128) && text(photo.storeHostname, 253) &&
    /^[a-z0-9][a-z0-9-]{0,62}\.myshopify\.com$/.test(photo.storeHostname) &&
    text(photo.shopifyProductId, 30) && shopifyId.test(photo.shopifyProductId) &&
    text(photo.shopifyVariantId, 30) && shopifyId.test(photo.shopifyVariantId);
}

function validStock(stock) {
  if (stock === undefined) return true;
  if (!knownKeys(stock, stockKeys) || typeof stock.onHand !== "string" || !stockQty.test(stock.onHand)) return false;
  if (stock.observedAt === undefined) return true;
  return Number.isFinite(Date.parse(stock.observedAt)) && /T.*Z$/.test(stock.observedAt);
}

export function inspectCatalogueExport(input) {
  if (!Array.isArray(input?.pages) || !input.pages.length) throw Error("A Cosmo catalogue export is required.");
  const company = input.pages[0]?.payload?.cosmoCompanyId;
  if (!text(company, 128)) throw Error("The export does not identify a Cosmo company.");
  const skus = new Set();
  const ids = new Set();
  const cursors = new Set();
  let skippedCount = 0;
  const payloads = [];
  for (const [index, page] of input.pages.entries()) {
    const payload = page?.payload;
    if (!knownKeys(payload, snapshotKeys) || payload.cosmoCompanyId !== company || payload.contractVersion !== version ||
        !Number.isFinite(Date.parse(payload.observedAt)) || !/T.*Z$/.test(payload.observedAt) ||
        !Array.isArray(payload.items) || payload.items.length > 50 || !Array.isArray(page.skipped)) {
      throw Error(`Invalid Cosmo export page ${index + 1}.`);
    }
    const last = index === input.pages.length - 1;
    if (last ? page.next !== null : !text(page.next, 200) || cursors.has(page.next)) {
      throw Error("The Cosmo export is incomplete or repeats a page.");
    }
    cursors.add(page.next);
    for (const item of payload.items) {
      if (!knownKeys(item, itemKeys) || !text(item.cosmoProductItemId, 128) || !text(item.sku, 200) ||
          !text(item.name, 200) || !text(item.brand, 200) || !knownKeys(item.prices, priceKeys) ||
          !Object.values(item.prices).every((amount) => amount === null || typeof amount === "string" && price.test(amount)) ||
          !validStock(item.stock) || !validPhoto(item.photo)) {
        throw Error(`Invalid item on Cosmo export page ${index + 1}.`);
      }
      if (skus.has(item.sku) || ids.has(item.cosmoProductItemId)) throw Error("The export repeats a SKU or Cosmo item ID.");
      skus.add(item.sku);
      ids.add(item.cosmoProductItemId);
    }
    for (let offset = 0; offset < payload.items.length; offset += portalBatchSize) {
      payloads.push({ ...payload, items: payload.items.slice(offset, offset + portalBatchSize) });
    }
    skippedCount += page.skipped.length;
  }
  return { company, itemCount: skus.size, skippedCount, payloads };
}

export async function sendCatalogueBatches(payloads, token, request = fetch) {
  let updated = 0;
  for (const [index, payload] of payloads.entries()) {
    let response;
    try {
      response = await request(endpoint, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(30_000),
        headers: {
          Authorization: `Bearer ${token}`, "Content-Type": "application/json", "X-Contract-Version": version,
        },
        body: JSON.stringify(payload),
      });
    } catch {
      throw Error(`Batch ${index + 1} could not be verified. Restart with the same export to replay safely.`);
    }
    const result = await response.json().catch(() => null);
    if (!response.ok || !Number.isInteger(result?.updated) || result.updated < 0 || result.updated > payload.items.length) {
      throw Error(`Batch ${index + 1} stopped with HTTP ${response.status}. Earlier batches were processed. Restart with the same export after review.`);
    }
    updated += result.updated;
  }
  return updated;
}

async function main() {
  const { values } = parseArgs({ options: { file: { type: "string" }, send: { type: "boolean" } } });
  if (!values.file) throw Error("Usage: node scripts/import-cosmo-catalogue.mjs --file <Cosmo export> [--send]");
  const checked = inspectCatalogueExport(JSON.parse(await readFile(values.file, "utf8")));
  console.log(`Cosmo catalogue: ${checked.itemCount} ready, ${checked.skippedCount} flagged by Cosmo, ${checked.payloads.length} batches.`);
  if (!values.send) return;
  const tokenFile = process.env.COSMO_CATALOGUE_IMPORT_TOKEN_FILE;
  if (!tokenFile) throw Error("Set COSMO_CATALOGUE_IMPORT_TOKEN_FILE to the protected catalogue credential file.");
  const token = await readFile(tokenFile, "utf8").then((value) => value.trim()).catch(() => "");
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw Error("The catalogue credential file is invalid or unavailable.");
  const updated = await sendCatalogueBatches(checked.payloads, token);
  console.log(`Completed the development catalogue import. Updated ${updated} items.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof SyntaxError ? "The Cosmo catalogue export could not be decoded." : error.message);
    process.exitCode = 1;
  });
}
