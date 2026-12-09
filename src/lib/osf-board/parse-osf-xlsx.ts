import "server-only";

import type { CellValue, Buffer as ExcelBuffer } from "exceljs";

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
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value).trim();
  }
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object" && "text" in value && typeof value.text === "string") {
    return value.text.trim();
  }
  if (typeof value === "object" && "result" in value) {
    return cellText(value.result as CellValue);
  }
  return "";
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
 * exceljs is loaded only when parsing (not on every OSF board page render).
 */
/** The sheet writes "No Barcode" for missing values; never store that as a barcode. */
export function cleanBarcode(value: string): string | null {
  const v = value.trim()
  return !v || /^no barcode$/i.test(v) ? null : v
}

export async function parseOsfXlsxBuffer(buffer: ArrayBuffer | Buffer): Promise<ParsedOsfXlsx> {
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  const data = buffer instanceof ArrayBuffer
    ? Buffer.from(buffer)
    : Buffer.from(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  await workbook.xlsx.load(data as unknown as ExcelBuffer);

  const main = workbook.getWorksheet("Main");
  if (!main) {
    throw new Error('OSF workbook must contain a "Main" sheet.');
  }

  let asOfDate: string | null = null;
  const info = workbook.getWorksheet("Info");
  if (info) {
    info.eachRow((row) => {
      const key = cellText(row.getCell(1).value);
      if (key === "asOfDate") asOfDate = cellText(row.getCell(2).value) || null;
    });
  }

  const headerRow = main.getRow(2);
  const headerIndex = new Map<string, number>();
  headerRow.eachCell({ includeEmpty: false }, (cell, col) => {
    const name = cellText(cell.value);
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

  main.eachRow((row, rowNumber) => {
    if (rowNumber <= 2) return;
    const sku = cellText(row.getCell(headerIndex.get("Variant SKU (_)")!).value);
    if (!sku) {
      skippedEmptySku++;
      return;
    }
    const qty = cellNumber(row.getCell(headerIndex.get("TOTAL ORDER QTY")!).value);
    if (qty == null || qty <= 0) {
      skippedNonPositiveQty++;
      return;
    }
    const brandName = cellText(row.getCell(headerIndex.get("Brand")!).value) || "Unknown brand";
    const description = cellText(row.getCell(headerIndex.get("Description")!).value);
    const erp1 = cellText(row.getCell(headerIndex.get("ERP1 Priority")!).value) || null;
    const erp2 = cellText(row.getCell(headerIndex.get("ERP2 Priority")!).value) || null;
    const stock = cellNumber(row.getCell(headerIndex.get("Total Stock")!).value);
    const rop = cellNumber(row.getCell(headerIndex.get("Total ROP")!).value);
    const imageUrl = imageCol
      ? cellText(row.getCell(imageCol).value) || null
      : null;

    rows.push({
      sku,
      barcode: barcodeCol ? cleanBarcode(cellText(row.getCell(barcodeCol).value)) : null,
      name: description || sku,
      brandName,
      erp1Priority: erp1,
      erp2Priority: erp2,
      stockOnHand: decimalString(stock),
      rop: decimalString(rop),
      reorderQty: String(qty),
      imageUrl: imageUrl?.startsWith("http") ? imageUrl : null,
    });
  });

  return { asOfDate, rows, skippedEmptySku, skippedNonPositiveQty };
}
