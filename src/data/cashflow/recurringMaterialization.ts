import { addDays, parseDateKey, toDateKey } from "../../lib/date.ts";
import type { RecurringFrequency } from "./types";

// Keep in step with cashflow-notion `lib/recurring-schedule.ts`: the web and
// every phone generate entries, and only agree when they compute identical dates.

export type RecurringRule = {
  frequency: RecurringFrequency;
  dayOfWeek: number | null;
  dayOfMonth: number | null;
  monthOfYear: number | null;
};

export type ResolvedRecurringRule = {
  frequency: RecurringFrequency;
  dayOfWeek: number;
  dayOfMonth: number;
  monthOfYear: number;
};

export class InvalidRecurringScheduleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidRecurringScheduleError";
  }
}

function assertDateKey(value: string, field: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new InvalidRecurringScheduleError(`Invalid ${field}`);
  const date = parseDateKey(value);
  if (!Number.isFinite(date.getTime()) || toDateKey(date) !== value) throw new InvalidRecurringScheduleError(`Invalid ${field}`);
}

/** Months are 1-based; a day past the end of the month becomes its last day. */
function clampedDate(year: number, month: number, day: number) {
  return toDateKey(new Date(year, month - 1, Math.min(day, new Date(year, month, 0).getDate())));
}

/** Older rules carry no explicit day; their anchor date defines it. */
export function resolveRecurringRule(rule: RecurringRule, anchorDate: string): ResolvedRecurringRule {
  assertDateKey(anchorDate, "next date");
  const anchor = parseDateKey(anchorDate);
  return {
    frequency: rule.frequency,
    dayOfWeek: rule.dayOfWeek ?? anchor.getDay(),
    dayOfMonth: rule.dayOfMonth ?? anchor.getDate(),
    monthOfYear: rule.monthOfYear ?? anchor.getMonth() + 1,
  };
}

function firstDateOnOrAfter(dateKey: string, rule: ResolvedRecurringRule): string {
  const date = parseDateKey(dateKey);
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  if (rule.frequency === "daily") return dateKey;
  if (rule.frequency === "weekly") return toDateKey(addDays(date, (rule.dayOfWeek - date.getDay() + 7) % 7));
  if (rule.frequency === "monthly") {
    const candidate = clampedDate(year, month, rule.dayOfMonth);
    if (candidate >= dateKey) return candidate;
    return month === 12 ? clampedDate(year + 1, 1, rule.dayOfMonth) : clampedDate(year, month + 1, rule.dayOfMonth);
  }
  if (rule.frequency === "yearly") {
    const candidate = clampedDate(year, rule.monthOfYear, rule.dayOfMonth);
    return candidate >= dateKey ? candidate : clampedDate(year + 1, rule.monthOfYear, rule.dayOfMonth);
  }
  throw new InvalidRecurringScheduleError("Invalid recurring frequency");
}

/** First occurrence the server knows about that has not been generated yet. */
export function nextServerDueDate(server: RecurringRule & { startDate: string; lastGenerated: string | null }): string {
  const rule = resolveRecurringRule(server, server.startDate);
  const from = server.lastGenerated && server.lastGenerated >= server.startDate
    ? toDateKey(addDays(parseDateKey(server.lastGenerated), 1))
    : server.startDate;
  return firstDateOnOrAfter(from, rule);
}

export function takeDueRecurringDates(
  nextDate: string,
  unresolved: RecurringRule,
  throughDate: string,
  limit: number,
) {
  assertDateKey(throughDate, "through date");
  if (!Number.isFinite(limit)) throw new InvalidRecurringScheduleError("Invalid materialization limit");
  const rule = resolveRecurringRule(unresolved, nextDate);
  const dates: string[] = [];
  let cursor = limit > 0 ? firstDateOnOrAfter(nextDate, rule) : nextDate;

  while (cursor <= throughDate && dates.length < Math.max(0, limit)) {
    dates.push(cursor);
    cursor = firstDateOnOrAfter(toDateKey(addDays(parseDateKey(cursor), 1)), rule);
  }

  return { dates, nextDate: cursor, rule };
}

/** The same occurrence gets the same id from web and from every phone. */
export function recurringEntryId(recurringId: string, dateKey: string) {
  return `auto-${recurringId}-${dateKey}`;
}
