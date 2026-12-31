// @ts-nocheck -- Executed directly by Bun's test runner.
import { expect, test } from "bun:test";
import { buildListTimeline, buildNowTimeline } from "./scheduleTimelines";

const block = (name, date, startTime, endTime, breakDurations = []) => ({ id: `${name}|${date}`, itemId: name, date, name, startTime, endTime, breakDurations });
const local = (date) => `${date.getDate()} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
const brief = (blocks, now, days = 1) => buildNowTimeline(blocks, new Date(now), "2026-12-30", days)
  .map(({ date, status, range }) => [local(date), status.type, status.item?.name, range && `${local(range.start)}>${local(range.end)}`].filter(Boolean).join(" "));

test("changes at every start, end and break", () => {
  const day = [block("Work", "2026-12-30", "09:00", "10:10", [10]), block("Gym", "2026-12-30", "12:00", "13:00"), block("Trip", "2026-12-30", null, null)];
  expect(brief(day, "2026-12-30T08:00:20")).toEqual([
    "30 08:00 next Work",
    "30 09:00 running Work 30 09:00>30 10:10",
    "30 09:30 break Work 30 09:30>30 09:40",
    "30 09:40 running Work 30 09:00>30 10:10",
    "30 10:10 next Gym",
    "30 12:00 running Gym 30 12:00>30 13:00",
    "30 13:00 done",
  ]);
  const midway = buildNowTimeline(day, new Date("2026-12-30T09:35:20"), "2026-12-30", 1);
  expect(midway[0].date).toEqual(new Date("2026-12-30T09:35:20"));
  expect(brief(day, "2026-12-30T09:35:20")[0]).toBe("30 09:35 break Work 30 09:30>30 09:40");
  expect(brief(day, "2026-12-30T12:00:20")).toEqual(["30 12:00 running Gym 30 12:00>30 13:00", "30 13:00 done"]);
});

test("a night block keeps its whole range across midnight, and later days follow", () => {
  const nights = ["2026-12-29", "2026-12-30", "2026-12-31"].map((date) => block("Sleep", date, "22:00", "06:00"));
  expect(brief(nights, "2026-12-30T01:00:00", 2)).toEqual([
    "30 01:00 running Sleep 29 22:00>30 06:00",
    "30 06:00 next Sleep",
    "30 22:00 running Sleep 30 22:00>31 06:00",
    "31 00:00 running Sleep 30 22:00>31 06:00",
    "31 06:00 next Sleep",
    "31 22:00 running Sleep 31 22:00>1 06:00",
  ]);
});

test("entries never go back in time and an empty week still says something", () => {
  const entries = buildNowTimeline([], new Date("2026-12-30T10:00:00"), "2026-12-30", 3);
  expect(entries.map((entry) => entry.status.type)).toEqual(["free", "free", "free"]);
  const times = entries.map((entry) => entry.date.getTime());
  expect(times).toEqual([...times].sort((first, second) => first - second));
});

test("the list marks past and running blocks, skips breaks and turns the page at midnight", () => {
  const blocks = [block("Sleep", "2026-12-29", "22:00", "06:00"), block("Work", "2026-12-30", "09:00", "10:10", [10]), block("Gym", "2026-12-31", "07:00", "08:00")];
  const lines = buildListTimeline(blocks, new Date("2026-12-30T05:00:20"), "2026-12-30", 2)
    .map(({ date, day, blocks: rows }) => `${local(date)} ${day.slice(-2)} ${rows.map((row) => `${row.item.name}:${row.status}`).join(" ")}`);
  expect(lines).toEqual([
    "30 05:00 30 Sleep:now Work:upcoming",
    "30 06:00 30 Sleep:past Work:upcoming",
    "30 09:00 30 Sleep:past Work:now",
    "30 10:10 30 Sleep:past Work:past",
    "31 00:00 31 Gym:upcoming",
    "31 07:00 31 Gym:now",
    "31 08:00 31 Gym:past",
  ]);
});
