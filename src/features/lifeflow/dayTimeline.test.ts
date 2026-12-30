// @ts-nocheck -- Executed directly by Bun's test runner.
import { expect, test } from "bun:test";
import { buildDayTimeline } from "./dayTimeline";

const block = (name, startTime, endTime, date = "2026-12-30") => ({ id: name, itemId: name, date, name, startTime, endTime, breakDurations: [] });
const brief = ({ rows }) => rows.map((row) => row.type === "block" ? `${row.item.name}:${row.status}` : row.type === "free" ? `free ${row.startTime} ${row.minutes}` : `now ${row.time}`);
const day = [block("Gym", "09:00", "10:00"), block("Meeting", "12:00", "13:00"), block("Sleep", "22:00", "06:00")];

test("a future day shows free slots between blocks within waking hours", () => {
  expect(brief(buildDayTimeline(day, [], null, true))).toEqual(["free 07:00 120", "Gym:null", "free 10:00 120", "Meeting:null", "free 13:00 540", "Sleep:null"]);
  expect(brief(buildDayTimeline(day, [], null, false))).toEqual(["Gym:null", "Meeting:null", "Sleep:null"]);
});

test("today marks the running block, dims finished ones and never offers past time", () => {
  const { rows } = buildDayTimeline(day, [], 12 * 60 + 35, true);
  expect(brief({ rows })).toEqual(["Gym:past", "Meeting:now", "free 13:00 540", "Sleep:upcoming"]);
  const running = rows.find((row) => row.status === "now");
  expect(running.remaining).toBe(25);
  expect(running.progress).toBeCloseTo(35 / 60);
  expect(brief(buildDayTimeline(day, [], 10 * 60 + 5, true))).toEqual(["Gym:past", "now 10:05", "free 10:15 105", "Meeting:upcoming", "free 13:00 540", "Sleep:upcoming"]);
});

test("a block from yesterday comes first and counts its whole length", () => {
  const sleep = block("Sleep", "22:00", "06:00", "2026-12-29");
  const { rows } = buildDayTimeline(day, [sleep], 2 * 60, true);
  expect(rows[0]).toMatchObject({ type: "block", continued: true, status: "now", remaining: 240, progress: 0.5 });
  expect(rows.map((row) => row.key)).toEqual([...new Set(rows.map((row) => row.key))]);
});

test("overlapping blocks leave no false gap; untimed items and empty days stay simple", () => {
  const overlap = [block("Long", "07:00", "12:00"), block("Short", "08:00", "09:00"), block("Late", "12:20", "22:00"), block("Trip", null, null)];
  const result = buildDayTimeline(overlap, [], null, true);
  expect(brief(result)).toEqual(["Long:null", "Short:null", "Late:null"]);
  expect(result.allDay.map((item) => item.name)).toEqual(["Trip"]);
  expect(buildDayTimeline([], [], 600, true).rows).toEqual([]);
});
