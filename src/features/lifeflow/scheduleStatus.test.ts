// @ts-nocheck -- Executed directly by Bun's test runner.
import { expect, test } from "bun:test";
import { getScheduleStatus } from "./scheduleStatus";

const block = (name, startTime, endTime, breakDurations = []) => ({ id: name, itemId: name, date: "2026-12-30", name, startTime, endTime, breakDurations });
const at = (time, blocks, continued = []) => {
  const [hours, minutes] = time.split(":").map(Number);
  const status = getScheduleStatus(blocks, continued, hours * 60 + minutes);
  return [status.type, status.item?.name, status.minutes].filter((value) => value !== undefined).join(" ");
};

test("follows the day from the first block to the last", () => {
  const day = [block("Work", "09:00", "12:00"), block("Gym", "12:30", "13:30")];
  expect(at("08:15", day)).toBe("next Work 45");
  expect(at("09:00", day)).toBe("running Work 180");
  expect(at("11:59", day)).toBe("running Work 1");
  expect(at("12:00", day)).toBe("next Gym 30");
  expect(at("13:30", day)).toBe("done");
  expect(at("10:00", [])).toBe("free");
  expect(at("10:00", [block("Trip", null, null)])).toBe("free");
});

test("counts down a break, then the block again", () => {
  const work = [block("Work", "09:00", "10:10", [10])];
  expect(at("09:29", work)).toBe("running Work 41");
  expect(at("09:30", work)).toBe("break Work 10");
  expect(at("09:39", work)).toBe("break Work 1");
  expect(at("09:40", work)).toBe("running Work 30");
});

test("handles nights, also with a break after midnight, and overlaps", () => {
  const sleep = block("Sleep", "22:00", "06:00");
  expect(at("23:00", [sleep])).toBe("running Sleep 420");
  expect(at("02:00", [sleep], [sleep])).toBe("running Sleep 240");
  expect(at("07:00", [sleep], [sleep])).toBe("next Sleep 900");
  expect(at("01:05", [], [block("Shift", "22:00", "04:10", [10])])).toBe("break Shift 5");
  expect(at("10:30", [block("Work", "09:00", "12:00"), block("Call", "10:00", "11:00")])).toBe("running Call 30");
});
