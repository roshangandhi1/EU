import { describe, expect, it } from "vitest";
import { buildXlsx, colName, crc32, sheetNames } from "../lib/xlsx";

describe("xlsx writer", () => {
  it("computes CRC-32 like zip does", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("names columns", () => {
    expect([0, 25, 26, 27, 701, 702].map(colName)).toEqual(["A", "Z", "AA", "AB", "ZZ", "AAA"]);
  });

  it("makes sheet names Excel accepts", () => {
    expect(sheetNames(["Chemicals and HSE", "a/b", "A very long sheet name that goes on and on", "Report", "report"]))
      .toEqual(["Chemicals and HSE", "a b", "A very long sheet name that goe", "Report", "report 2"]);
  });

  it("writes a zip with the workbook parts, escaping text", () => {
    const bytes = buildXlsx([{ name: "Rapport", rows: [[{ v: "Désherbage <cercle> & co", s: "header" }, 12.5, null, { v: 0.5, s: "pct" }]] }]);
    expect([...bytes.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const text = new TextDecoder().decode(bytes);
    for (const part of ["[Content_Types].xml", "xl/workbook.xml", "xl/styles.xml", "xl/worksheets/sheet1.xml"]) expect(text).toContain(part);
    expect(text).toContain("Désherbage &lt;cercle&gt; &amp; co");
    expect(text).toContain('<c r="B1" s="4"><v>12.5</v></c>');
    expect(text).toContain('<c r="D1" s="5"><v>0.5</v></c>');
    expect(text).toContain('name="Rapport"');
  });
});
