// @ts-nocheck -- Executed directly by Bun's test runner.
import { expect, test } from "bun:test";
import { buildWeekGrid, placeSegments, weekRange } from "./weekGrid";

const MONDAY = "2026-12-28";
const block = (name, date, startTime, endTime, extra = {}) => ({
  id: `${name}:${date}`, itemId: name, kind: "event", name, date, originalDate: date, startTime, endTime, breakDurations: [], ...extra,
});
const brief = (day) => day.segments.map((part) => `${part.item.name} ${part.startMinutes}-${part.endMinutes} ${part.lane}/${part.laneCount}${part.continued ? " continued" : ""}`);
const window = ({ fromHour, toHour }) => [fromHour, toHour];
const place = (blocks) => {
  const grid = buildWeekGrid(MONDAY, blocks);
  return placeSegments(grid.days[0].segments, { ...grid, hourHeight: 30, minHeight: 12 });
};

test("the week starts on Monday, also from a Sunday and across a new year", () => {
  expect(weekRange("2026-12-28")).toEqual({ start: MONDAY, days: 7 });
  expect(weekRange("2026-12-30").start).toBe(MONDAY);
  expect(weekRange("2027-01-03").start).toBe(MONDAY);
  expect(weekRange("2027-01-04").start).toBe("2027-01-04");
  expect(weekRange("2024-03-03").start).toBe("2024-02-26");
  expect(buildWeekGrid(MONDAY, []).days.map((day) => day.date)).toEqual([
    "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03",
  ]);
});

test("the visible window grows in whole hours only as far as the blocks need", () => {
  expect(window(buildWeekGrid(MONDAY, []))).toEqual([6, 22]);
  expect(window(buildWeekGrid(MONDAY, [block("Work", MONDAY, "06:00", "22:00")]))).toEqual([6, 22]);
  expect(window(buildWeekGrid(MONDAY, [block("Run", MONDAY, "05:30", "06:15"), block("Read", "2026-12-31", "21:30", "22:10")]))).toEqual([5, 23]);
  expect(window(buildWeekGrid(MONDAY, [block("Sleep", MONDAY, "23:00", "05:00")]))).toEqual([0, 24]);
  expect(window(buildWeekGrid(MONDAY, [block("Late", MONDAY, "22:30", "00:00")]))).toEqual([6, 24]);
});

test("overnight blocks are split at midnight, including both week edges", () => {
  const { days } = buildWeekGrid(MONDAY, [
    block("Before", "2026-12-27", "22:00", "06:00"),
    block("Earlier", "2026-12-27", "10:00", "11:00"),
    block("New year", "2026-12-31", "23:00", "01:30"),
    block("Last", "2027-01-03", "22:00", "06:00"),
  ]);
  expect(days.map(brief)).toEqual([
    ["Before 0-360 0/1 continued"], [], [], ["New year 1380-1440 0/1"], ["New year 0-90 0/1 continued"], [], ["Last 1320-1440 0/1"],
  ]);
});

test("a block ending at midnight has no second part", () => {
  const { days } = buildWeekGrid(MONDAY, [block("Late", MONDAY, "22:00", "00:00")]);
  expect(days.slice(0, 2).map(brief)).toEqual([["Late 1320-1440 0/1"], []]);
});

test("only overlapping blocks share the width", () => {
  const lanes = (...blocks) => brief(buildWeekGrid(MONDAY, blocks).days[0]);
  expect(lanes(block("A", MONDAY, "09:00", "10:00"), block("B", MONDAY, "10:00", "11:00"))).toEqual(["A 540-600 0/1", "B 600-660 0/1"]);
  expect(lanes(block("A", MONDAY, "09:00", "10:00"), block("B", MONDAY, "09:30", "11:00"), block("C", MONDAY, "11:00", "12:00")))
    .toEqual(["A 540-600 0/2", "B 570-660 1/2", "C 660-720 0/1"]);
  // A and C only meet through B, so they reuse the same lane.
  expect(lanes(block("A", MONDAY, "09:00", "10:00"), block("B", MONDAY, "09:30", "11:00"), block("C", MONDAY, "10:30", "12:00")))
    .toEqual(["A 540-600 0/2", "B 570-660 1/2", "C 630-720 0/2"]);
  expect(lanes(block("Sleep", "2026-12-27", "22:00", "06:00"), block("Run", MONDAY, "05:30", "06:30")))
    .toEqual(["Sleep 0-360 0/2 continued", "Run 330-390 1/2"]);
});

test("moved occurrences appear on their new date", () => {
  const { days } = buildWeekGrid(MONDAY, [block("Moved", "2026-12-30", "09:00", "10:00", { originalDate: MONDAY, overridden: true })]);
  expect(days.map((day) => day.segments.length)).toEqual([0, 0, 1, 0, 0, 0, 0]);
});

test("untimed events are listed per day; untimed habits and the day before are not", () => {
  const { days } = buildWeekGrid(MONDAY, [
    block("Old", "2026-12-27", null, null), block("Trip", MONDAY, null, null), block("Water", MONDAY, null, null, { kind: "habit" }),
  ]);
  expect(days.map((day) => day.untimedEvents.map((item) => item.name))).toEqual([["Trip"], [], [], [], [], [], []]);
  expect(days[0].segments).toEqual([]);
});

test("short blocks get the minimum height without covering their neighbours", () => {
  const top = (hour) => (hour - 6) * 30;
  expect(place([block("Pill", MONDAY, "09:00", "09:05")])[0]).toMatchObject({ top: top(9), height: 12 });
  expect(place([block("Late", MONDAY, "21:55", "22:00")])[0]).toMatchObject({ top: top(22) - 12, height: 12 });

  const [before, pill, after] = place([
    block("Before", MONDAY, "08:00", "09:00"), block("Pill", MONDAY, "09:00", "09:05"), block("After", MONDAY, "09:05", "10:05"),
  ]);
  expect(before).toMatchObject({ top: top(8), height: 30, laneCount: 1 });
  expect(pill).toMatchObject({ top: top(9), height: 12, laneCount: 1 });
  expect(after.top).toBe(top(9) + 12);
  expect(after.top + after.height).toBeCloseTo(top(10) + 2.5);
});

test("a dense run of short blocks does not drift away from its times", () => {
  const run = ["00", "05", "10", "15", "20", "25"].map((minute, index, all) => block(minute, MONDAY, `09:${minute}`, `09:${all[index + 1] ?? "30"}`));
  for (const part of place(run)) {
    expect(part.height).toBeGreaterThanOrEqual(12);
    expect(Math.abs(part.top - (part.startMinutes / 60 - 6) * 30)).toBeLessThanOrEqual(12);
  }
});

test("hit areas grow around short blocks but never into a neighbour", () => {
  const [alone] = place([block("Pill", MONDAY, "09:00", "09:05")]);
  expect(alone).toMatchObject({ hitTop: 10, hitBottom: 10 });
  const [first, second] = place([block("A", MONDAY, "09:00", "09:15"), block("B", MONDAY, "09:30", "09:45")]);
  expect(first.top + first.height + first.hitBottom).toBeLessThanOrEqual(second.top - second.hitTop);
  const [long, short] = place([block("Long", MONDAY, "08:00", "09:00"), block("Short", MONDAY, "09:00", "09:10")]);
  expect([long.hitBottom, short.hitTop]).toEqual([0, 0]);
});
