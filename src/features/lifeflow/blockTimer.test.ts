// @ts-nocheck -- Executed directly by Bun's test runner.
import { expect, test } from "bun:test";

import { formatCountdown, getBlockTimer, timerBlockId } from "./blockTimer.ts";

const block = (values = {}) => ({ id: "a|2026-12-30", name: "Work", date: "2026-12-30", color: "#5B8CFF", breakDurations: [], startTime: "09:00", endTime: "11:00", ...values });
const at = (value) => new Date(value).getTime();
const read = (value, now) => {
  const { type, start, end } = getBlockTimer(value, at(now));
  return [type, start.getTime(), end.getTime()];
};

test("counts a block from its first to its last moment", () => {
  const range = [at("2026-12-30T09:00:00"), at("2026-12-30T11:00:00")];
  expect(read(block(), "2026-12-30T08:59:59")).toEqual(["upcoming", ...range]);
  expect(read(block(), "2026-12-30T09:00:00")).toEqual(["running", ...range]);
  expect(read(block(), "2026-12-30T10:59:59.999")).toEqual(["running", ...range]);
  expect(read(block(), "2026-12-30T11:00:00")).toEqual(["done", ...range]);
});

test("follows a block past midnight", () => {
  const night = block({ startTime: "23:00", endTime: "06:00" });
  expect(read(night, "2026-12-31T05:00:00")).toEqual(["running", at("2026-12-30T23:00:00"), at("2026-12-31T06:00:00")]);
  expect(read(night, "2026-12-31T06:00:00")[0]).toBe("done");
});

test("counts down a break, then the block again", () => {
  // Two focus parts of 55 minutes around a break of 10.
  const paused = block({ breakDurations: [10] });
  expect(read(paused, "2026-12-30T09:54:59")[0]).toBe("running");
  expect(read(paused, "2026-12-30T09:55:00")).toEqual(["break", at("2026-12-30T09:55:00"), at("2026-12-30T10:05:00")]);
  expect(read(paused, "2026-12-30T10:05:00")).toEqual(["running", at("2026-12-30T09:00:00"), at("2026-12-30T11:00:00")]);
});

test("formats the countdown", () => {
  expect(formatCountdown(2 * 3600_000)).toBe("2:00:00");
  expect(formatCountdown(3909_000)).toBe("1:05:09");
  expect(formatCountdown(59 * 60_000 + 59_000)).toBe("59:59");
  expect(formatCountdown(1)).toBe("00:01");
  expect(formatCountdown(-5)).toBe("00:00");
});

test("only a notification about a running block opens the timer", () => {
  const data = { kind: "item-occurrence-reminder", occurrenceId: "a|2026-12-30", url: "/schedule" };
  expect(timerBlockId({ ...data, event: "start" })).toBe("a|2026-12-30");
  expect(timerBlockId({ ...data, event: "break-start-0" })).toBe("a|2026-12-30");
  expect(timerBlockId({ ...data, event: "end" })).toBeNull();
  expect(timerBlockId({ kind: "standalone-budget-alert", url: "/forms/categories" })).toBeNull();
  expect(timerBlockId(undefined)).toBeNull();
});
