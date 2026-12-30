import type { ItemOccurrence } from "@/data/lifeflow/types";
import { addDaysToDateKey, parseDateKey, toDateKey } from "../../lib/date.ts";

const MAX_DOTS = 3;

export type MonthCell = {
  date: string;
  day: number;
  inMonth: boolean;
  /** Colors of the first events of the day. */
  colors: string[];
  /** Events that did not get a dot. */
  extra: number;
  eventCount: number;
};

/** The full Monday-first weeks that cover the month of `date`. */
export function monthGridRange(date: string): { start: string; days: number } {
  const first = `${date.slice(0, 7)}-01`;
  const firstDate = parseDateKey(first);
  const leading = (firstDate.getDay() + 6) % 7;
  const daysInMonth = new Date(firstDate.getFullYear(), firstDate.getMonth() + 1, 0).getDate();
  return { start: addDaysToDateKey(first, -leading), days: Math.ceil((leading + daysInMonth) / 7) * 7 };
}

/** Same day in another month, or its last day when the month is shorter. */
export function shiftMonth(date: string, months: number): string {
  const current = parseDateKey(date);
  const lastDay = new Date(current.getFullYear(), current.getMonth() + months + 1, 0);
  return toDateKey(new Date(lastDay.getFullYear(), lastDay.getMonth(), Math.min(current.getDate(), lastDay.getDate())));
}

/** Only events count: daily habits would otherwise mark every day. */
export function buildMonthCells(date: string, occurrences: ItemOccurrence[]): MonthCell[] {
  const colorsByDate = new Map<string, string[]>();
  for (const item of occurrences) {
    if (item.kind !== "event") continue;
    const colors = colorsByDate.get(item.date);
    if (colors) colors.push(item.color);
    else colorsByDate.set(item.date, [item.color]);
  }
  const { start, days } = monthGridRange(date);
  return Array.from({ length: days }, (_, index) => {
    const cellDate = addDaysToDateKey(start, index);
    const colors = colorsByDate.get(cellDate) ?? [];
    return {
      date: cellDate,
      day: Number(cellDate.slice(8)),
      inMonth: cellDate.slice(0, 7) === date.slice(0, 7),
      colors: colors.slice(0, MAX_DOTS),
      extra: Math.max(0, colors.length - MAX_DOTS),
      eventCount: colors.length,
    };
  });
}
