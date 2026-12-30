// @ts-nocheck -- Executed directly by Node's type-stripping test runner.
import assert from "node:assert/strict";
import test from "node:test";

import { nextServerDueDate, recurringEntryId, takeDueRecurringDates } from "./recurringMaterialization.ts";

const rule = (frequency, overrides = {}) => ({ frequency, dayOfWeek: null, dayOfMonth: null, monthOfYear: null, ...overrides });
const take = (...args) => { const { dates, nextDate } = takeDueRecurringDates(...args); return { dates, nextDate }; };

test("bounded recurring catch-up continues without gaps or duplicates", () => {
  const first = take("2026-01-01", rule("daily"), "2026-01-05", 3);
  assert.deepEqual(first, { dates: ["2026-01-01", "2026-01-02", "2026-01-03"], nextDate: "2026-01-04" });
  assert.deepEqual(take(first.nextDate, rule("daily"), "2026-01-05", 3), {
    dates: ["2026-01-04", "2026-01-05"], nextDate: "2026-01-06",
  });
});

test("zero and negative limits do not advance the recurring cursor", () => {
  assert.deepEqual(take("2026-01-01", rule("weekly"), "2026-02-01", 0), { dates: [], nextDate: "2026-01-01" });
  assert.equal(take("2026-01-01", rule("daily"), "2026-02-01", -1).nextDate, "2026-01-01");
});

test("monthly recurrence clamps to short months and returns to its day", () => {
  assert.deepEqual(take("2025-01-31", rule("monthly"), "2025-04-30", 4), {
    dates: ["2025-01-31", "2025-02-28", "2025-03-31", "2025-04-30"], nextDate: "2025-05-31",
  });
  // The cursor is resting on a clamped date; the stored day still wins.
  assert.deepEqual(take("2025-02-28", rule("monthly", { dayOfMonth: 31 }), "2025-03-31", 5).dates, ["2025-02-28", "2025-03-31"]);
  assert.deepEqual(take("2024-01-31", rule("monthly"), "2024-03-31", 3).dates, ["2024-01-31", "2024-02-29", "2024-03-31"]);
});

test("yearly recurrence keeps a leap day", () => {
  assert.deepEqual(take("2024-02-29", rule("yearly"), "2028-12-31", 9).dates,
    ["2024-02-29", "2025-02-28", "2026-02-28", "2027-02-28", "2028-02-29"]);
});

test("the next server date is never one that was already generated", () => {
  const server = (overrides) => ({ ...rule("monthly", { dayOfMonth: 5 }), startDate: "2026-10-05", lastGenerated: null, ...overrides });
  assert.equal(nextServerDueDate(server({})), "2026-10-05");
  assert.equal(nextServerDueDate(server({ lastGenerated: "2026-12-05" })), "2027-01-05");
  assert.equal(nextServerDueDate(server({ startDate: "2027-01-05", lastGenerated: "2026-10-05" })), "2027-01-05");
  assert.equal(nextServerDueDate({ ...rule("weekly", { dayOfWeek: 1 }), startDate: "2026-12-30", lastGenerated: null }), "2027-01-04");
});

test("malformed schedules fail", () => {
  assert.throws(() => takeDueRecurringDates("2026-02-30", rule("daily"), "2026-03-01", 2), /Invalid next date/);
  assert.throws(() => takeDueRecurringDates("2026-01-01", rule("hourly"), "2027-01-01", 2), /frequency/);
});

test("an occurrence id is stable and accepted by the sync API", () => {
  assert.equal(recurringEntryId("recurring-entry-1", "2026-12-30"), "auto-recurring-entry-1-2026-12-30");
  assert.match(recurringEntryId("3f0c9a52-5d0a-4a0b-9d8e-3f0c9a525d0a", "2026-12-30"), /^[A-Za-z0-9_-]{1,100}$/);
});
