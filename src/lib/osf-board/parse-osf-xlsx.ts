import "server-only";

type CellValue = string | number | boolean | Date | null | undefined;

export type ParsedOsfXlsxRow = {
  sku: string;
  barcode: string | null;
  name: string;
  brandName: string;
  erp1Priority: string | null;
  erp2Priority: string | null;
  stockOnHand: string | null;
  rop: string | null;
  reorderQty: string;
  imageUrl: string | null;
};

export type ParsedOsfXlsx = {
  asOfDate: string | null;
  rows: ParsedOsfXlsxRow[];
  skippedEmptySku: number;
  skippedNonPositiveQty: number;
};

const REQUIRED = [
  "Variant SKU (_)",
  "Description",
  "Brand",
  "ERP1 Priority",
  "ERP2 Priority",
  "Total Stock",
  "Total ROP",
  "TOTAL ORDER QTY",
] as const;

function cellText(value: CellValue): string {
  if (value == null) return "";
  if (value instanceof Date) return value.toISOString();
  return String(value).trim();
}

function cellNumber(value: CellValue): number | null {
  const text = cellText(value);
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

function decimalString(value: number | null): string | null {
  if (value == null) return null;
  return String(value);
}

/**
 * Parse Cosmo OSF workbook (Main + optional Info).
 * Keeps rows with TOTAL ORDER QTY > 0 for the Staff ordering board.
 * read-excel-file is loaded only when parsing (not on every OSF board page render).
 */
/** The sheet writes "No Barcode" for missing values; never store that as a barcode. */
export function cleanBarcode(value: string): string | null {
  const v = value.trim()
  return !v || /^no barcode$/i.test(v) ? null : v
}

export async function parseOsfXlsxBuffer(buffer: ArrayBuffer | Buffer): Promise<ParsedOsfXlsx> {
  const readXlsxFile = (await import("read-excel-file/node")).default;
  const data = buffer instanceof ArrayBuffer
    ? Buffer.from(buffer)
    : Buffer.from(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const sheets = (await readXlsxFile(data)) as { sheet: string; data: CellValue[][] }[];

  const main = sheets.find((entry) => entry.sheet === "Main")?.data;
  if (!main) {
    throw new Error('OSF workbook must contain a "Main" sheet.');
  }

  let asOfDate: string | null = null;
  for (const row of sheets.find((entry) => entry.sheet === "Info")?.data ?? []) {
    if (cellText(row[0]) === "asOfDate") asOfDate = cellText(row[1]) || null;
  }

  // Row 2 holds the headers; data starts on row 3.
  const headerIndex = new Map<string, number>();
  (main[1] ?? []).forEach((cell, col) => {
    const name = cellText(cell);
    if (name) headerIndex.set(name, col);
  });

  for (const name of REQUIRED) {
    if (!headerIndex.has(name)) {
      throw new Error(`OSF Main sheet is missing column "${name}".`);
    }
  }

  const imageCol = headerIndex.get("Image Src") ?? null;
  const barcodeCol = headerIndex.get("Variant Barcode") ?? headerIndex.get("Barcode") ?? null;
  const rows: ParsedOsfXlsxRow[] = [];
  let skippedEmptySku = 0;
  let skippedNonPositiveQty = 0;

  for (const row of main.slice(2)) {
    if (row.every((cell) => cell == null)) continue; // blank spreadsheet rows are not data
    const at = (name: string) => row[headerIndex.get(name)!];
    const sku = cellText(at("Variant SKU (_)"));
    if (!sku) {
      skippedEmptySku++;
      continue;
    }
    const qty = cellNumber(at("TOTAL ORDER QTY"));
    if (qty == null || qty <= 0) {
      skippedNonPositiveQty++;
      continue;
    }
    const brandName = cellText(at("Brand")) || "Unknown brand";
    const description = cellText(at("Description"));
    const erp1 = cellText(at("ERP1 Priority")) || null;
    const erp2 = cellText(at("ERP2 Priority")) || null;
    const stock = cellNumber(at("Total Stock"));
    const rop = cellNumber(at("Total ROP"));
    const imageUrl = imageCol != null ? cellText(row[imageCol]) || null : null;

    rows.push({
      sku,
      barcode: barcodeCol != null ? cleanBarcode(cellText(row[barcodeCol])) : null,
      name: description || sku,
      brandName,
      erp1Priority: erp1,
      erp2Priority: erp2,
      stockOnHand: decimalString(stock),
      rop: decimalString(rop),
      reorderQty: String(qty),
      imageUrl: imageUrl?.startsWith("http") ? imageUrl : null,
    });
  }

  return { asOfDate, rows, skippedEmptySku, skippedNonPositiveQty };
}
