// @ts-nocheck -- Executed directly by Bun's test runner.
import { expect, test } from "bun:test";
import { buildMonthCells, monthGridRange, shiftMonth } from "./monthGrid";

const item = (date, color, kind = "event", originalDate = date) => ({ id: `${color}|${originalDate}`, itemId: color, kind, color, date, originalDate, startTime: null, endTime: null });
const cell = (cells, date) => cells.find((value) => value.date === date);

test("the grid uses only as many Monday-first weeks as the month needs", () => {
  expect(monthGridRange("2027-02-14")).toEqual({ start: "2027-02-01", days: 28 });
  expect(monthGridRange("2026-12-30")).toEqual({ start: "2026-11-30", days: 35 });
  // Starts on a Sunday, so the first week holds a single day of the month.
  expect(monthGridRange("2026-11-01")).toEqual({ start: "2026-10-26", days: 42 });
  expect(monthGridRange("2028-02-29")).toEqual({ start: "2028-01-31", days: 35 });
});

test("the grid crosses into the neighbouring years", () => {
  expect(monthGridRange("2027-01-31")).toEqual({ start: "2026-12-28", days: 35 });
  const january = buildMonthCells("2027-01-31", []);
  expect(january[0]).toMatchObject({ date: "2026-12-28", day: 28, inMonth: false });
  expect(january[4]).toMatchObject({ date: "2027-01-01", day: 1, inMonth: true });
  const december = buildMonthCells("2026-12-01", []);
  expect(december.at(-1)).toMatchObject({ date: "2027-01-03", day: 3, inMonth: false });
});

test("every date of the grid appears once and in order", () => {
  for (let month = 1; month <= 12; month += 1) {
    const key = `2026-${String(month).padStart(2, "0")}`;
    const dates = buildMonthCells(`${key}-15`, []).map((value) => value.date);
    expect(dates).toEqual([...new Set(dates)].sort());
    expect(dates.length % 7).toBe(0);
    expect(dates.filter((date) => date.startsWith(key))).toHaveLength(new Date(2026, month, 0).getDate());
  }
});

test("a day shows at most three dots and counts the rest", () => {
  const cells = buildMonthCells("2026-12-30", [
    ...["a", "b", "c"].map((color) => item("2026-12-09", color)),
    ...["a", "b", "c", "d", "e"].map((color) => item("2026-12-10", color)),
  ]);
  expect(cell(cells, "2026-12-09")).toMatchObject({ colors: ["a", "b", "c"], extra: 0, eventCount: 3 });
  expect(cell(cells, "2026-12-10")).toMatchObject({ colors: ["a", "b", "c"], extra: 2, eventCount: 5 });
  expect(cell(cells, "2026-12-11")).toMatchObject({ colors: [], extra: 0, eventCount: 0 });
});

test("habits never count", () => {
  const cells = buildMonthCells("2026-12-30", [item("2026-12-10", "habit", "habit"), item("2026-12-10", "event")]);
  expect(cell(cells, "2026-12-10")).toMatchObject({ colors: ["event"], extra: 0, eventCount: 1 });
});

test("a moved occurrence counts on the day it moved to", () => {
  const cells = buildMonthCells("2026-12-30", [item("2026-12-12", "moved", "event", "2026-12-10")]);
  expect(cell(cells, "2026-12-10").eventCount).toBe(0);
  expect(cell(cells, "2026-12-12").colors).toEqual(["moved"]);
});

test("changing month keeps the day, or uses the last one of a shorter month", () => {
  expect([shiftMonth("2026-12-30", 1), shiftMonth("2026-12-30", 2), shiftMonth("2027-01-15", -1), shiftMonth("2028-01-31", 1)])
    .toEqual(["2027-01-30", "2027-02-28", "2026-12-15", "2028-02-29"]);
});
