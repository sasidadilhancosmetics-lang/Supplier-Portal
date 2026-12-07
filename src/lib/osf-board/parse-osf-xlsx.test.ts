import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";

import { parseOsfXlsxBuffer } from "./parse-osf-xlsx";

async function buildSampleWorkbook(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const info = wb.addWorksheet("Info");
  info.addRow(["asOfDate", "2026-12-01"]);
  const main = wb.addWorksheet("Main");
  main.addRow([]);
  main.addRow([
    "Variant SKU (_)",
    "Base SKU",
    "ERP1 Priority",
    "ERP2 Priority",
    "Description",
    "Brand",
    "Total Stock",
    "Total ROP",
    "TOTAL ORDER QTY",
    "Image Src",
  ]);
  main.addRow([
    "ANU03_1",
    "ANU03",
    "Top",
    "Low",
    "Anua serum",
    "Anua",
    40,
    200,
    107,
    "https://cdn.example.test/a.webp",
  ]);
  main.addRow([
    "SKIP_0",
    "SKIP",
    "Low",
    null,
    "Zero qty",
    "SkipBrand",
    1,
    1,
    0,
    null,
  ]);
  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

describe("parseOsfXlsxBuffer", () => {
  it("keeps positive TOTAL ORDER QTY rows and OSF priorities", async () => {
    const parsed = await parseOsfXlsxBuffer(await buildSampleWorkbook());
    expect(parsed.asOfDate).toBe("2026-12-01");
    expect(parsed.skippedNonPositiveQty).toBe(1);
    expect(parsed.rows).toEqual([
      {
        sku: "ANU03_1",
        barcode: null,
        name: "Anua serum",
        brandName: "Anua",
        erp1Priority: "Top",
        erp2Priority: "Low",
        stockOnHand: "40",
        rop: "200",
        reorderQty: "107",
        imageUrl: "https://cdn.example.test/a.webp",
      },
    ]);
  });
});
