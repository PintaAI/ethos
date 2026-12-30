// @ts-nocheck -- Executed directly by Bun's test runner.
import { expect, test } from "bun:test";
import { boxesNearMinutes, dragDialRange, sameDialRange } from "./dialDrag";

const origin = { startTime: "09:00", endTime: "10:00" };

test("a shaky finger never changes the time", () => {
  for (const mode of ["range", "start", "end"]) {
    expect(sameDialRange(dragDialRange(mode, origin, 560, 567), origin)).toBe(true);
    expect(sameDialRange(dragDialRange(mode, origin, 560, 553), origin)).toBe(true);
  }
});

test("moving keeps the duration, also past midnight", () => {
  expect(dragDialRange("range", origin, 570, 600)).toEqual({ startTime: "09:30", endTime: "10:30" });
  expect(dragDialRange("range", { startTime: "23:00", endTime: "23:45" }, 1430, 20)).toEqual({ startTime: "23:30", endTime: "00:15" });
});

test("handles follow the finger's distance, not where the handle was grabbed", () => {
  expect(dragDialRange("end", origin, 625, 655)).toEqual({ startTime: "09:00", endTime: "10:30" });
  expect(dragDialRange("start", { startTime: "09:10", endTime: "10:00" }, 550, 535)).toEqual({ startTime: "09:00", endTime: "10:00" });
  expect(dragDialRange("end", origin, 600, 540)).toEqual({ startTime: "09:00", endTime: "09:15" });
});

test("short blocks can be hit nearby and overlapping blocks are all reachable", () => {
  const short = { id: "short", startTime: "12:00", endTime: "12:15" };
  const long = { id: "long", startTime: "11:00", endTime: "13:00" };
  expect(boxesNearMinutes([short], 750, 20)).toEqual([short]);
  expect(boxesNearMinutes([short], 700, 20)).toEqual([short]);
  expect(boxesNearMinutes([short], 780, 20)).toEqual([]);
  expect(boxesNearMinutes([long, short], 725, 20)).toEqual([short, long]);
  expect(boxesNearMinutes([{ startTime: "23:00", endTime: "06:00" }], 60, 20)).toHaveLength(1);
});
