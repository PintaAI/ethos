// @ts-nocheck -- Executed directly by Bun's test runner.
import { expect, test } from "bun:test";
import { crc32, inflateSync } from "node:zlib";
import { blockBadgePng } from "./blockBadge";

test("every painted image is a valid PNG in the block's color", () => {
  for (const color of ["#5B8CFF", "#FF9F43", "#fff2a8"]) {
    const png = Buffer.from(blockBadgePng(color));
    const chunks = {};
    for (let offset = 8; offset < png.length;) {
      const length = png.readUInt32BE(offset);
      const type = png.toString("latin1", offset + 4, offset + 8);
      expect(png.readUInt32BE(offset + 8 + length)).toBe(crc32(png.subarray(offset + 4, offset + 8 + length)));
      chunks[type] = png.subarray(offset + 8, offset + 8 + length);
      offset += 12 + length;
    }
    expect(Object.keys(chunks)).toEqual(["IHDR", "PLTE", "IDAT", "IEND"]);
    expect(`#${chunks.PLTE.toString("hex", 0, 3)}`).toBe(color.toLowerCase());
    expect(chunks.PLTE.toString("hex", 45)).toBe(color === "#fff2a8" ? "111827" : "ffffff");
    // 240 rows of a filter byte and 240 four-bit pixels.
    expect(inflateSync(chunks.IDAT).length).toBe(240 * 121);
  }
});

test("colors it cannot read give no image", () => {
  expect(blockBadgePng("tomato")).toBeNull();
  expect(blockBadgePng("#fff")).toBeNull();
});
