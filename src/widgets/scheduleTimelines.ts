import type { ItemOccurrence } from "@/data/lifeflow/types";
import { buildDayTimeline, type DayTimelineRow } from "../features/lifeflow/dayTimeline.ts";
import { getScheduleStatus, type ScheduleStatus } from "../features/lifeflow/scheduleStatus.ts";
import { addDaysToDateKey, parseDateKey } from "../lib/date.ts";
import { getTimeBoxBreakRanges, isOvernightTimeBox, minutesToTime, timeToMinutes } from "../lib/timeBox.ts";

const MINUTES_IN_DAY = 24 * 60;

export type NowEntry = {
  date: Date;
  status: ScheduleStatus;
  /** When the running block or break began and ends, also across midnight. */
  range: { start: Date; end: Date; endTime: string } | null;
};

export type ListEntry = { date: Date; day: string; blocks: Extract<DayTimelineRow, { type: "block" }>[] };

type Moment = { date: Date; day: string; minutes: number; own: ItemOccurrence[]; continued: ItemOccurrence[] };

/** What the schedule says from `now` on, with one entry for every moment that changes. */
export function buildNowTimeline(occurrences: ItemOccurrence[], now: Date, today: string, days: number): NowEntry[] {
  return momentsOf(occurrences, now, today, days, true).map(({ date, day, minutes, own, continued }) => {
    const status = getScheduleStatus(own, continued, minutes);
    return { date, status, range: rangeOf(status, day, minutes) };
  });
}

/** The day's blocks from `now` on, with one entry for every start, end and new day. */
export function buildListTimeline(occurrences: ItemOccurrence[], now: Date, today: string, days: number): ListEntry[] {
  return momentsOf(occurrences, now, today, days, false).map(({ date, day, minutes, own, continued }) => ({
    date,
    day,
    blocks: buildDayTimeline(own, continued, minutes, false).rows.filter((row) => row.type === "block"),
  }));
}

function momentsOf(occurrences: ItemOccurrence[], now: Date, today: string, days: number, withBreaks: boolean): Moment[] {
  const timed = occurrences.filter((item) => item.startTime !== null && item.endTime !== null);
  const moments: Moment[] = [];
  for (let index = 0; index < days; index += 1) {
    const day = addDaysToDateKey(today, index);
    const yesterday = addDaysToDateKey(day, -1);
    const own = timed.filter((item) => item.date === day);
    const continued = timed.filter((item) => item.date === yesterday && isOvernightTimeBox(item.startTime!, item.endTime!));
    const from = index === 0 ? now.getHours() * 60 + now.getMinutes() : 0;
    const changes = new Set([from]);
    for (const item of [...own, ...continued]) {
      const start = timeToMinutes(item.startTime!) - (item.date === day ? 0 : MINUTES_IN_DAY);
      const overnight = isOvernightTimeBox(item.startTime!, item.endTime!);
      changes.add(start).add(timeToMinutes(item.endTime!) + (overnight && item.date === day ? MINUTES_IN_DAY : 0));
      if (!withBreaks) continue;
      for (const pause of getTimeBoxBreakRanges(item.startTime!, item.endTime!, item.breakDurations)) {
        changes.add(start + pause.startOffset).add(start + pause.endOffset);
      }
    }
    for (const minutes of [...changes].sort((first, second) => first - second)) {
      if (minutes < from || minutes >= MINUTES_IN_DAY) continue;
      moments.push({ date: moments.length === 0 ? now : at(day, minutes), day, minutes, own, continued });
    }
  }
  return moments;
}

function rangeOf(status: ScheduleStatus, day: string, minutes: number) {
  if (status.type !== "running" && status.type !== "break") return null;
  const { item } = status;
  const end = minutes + status.minutes;
  let start = timeToMinutes(item.startTime!) - (item.date === day ? 0 : MINUTES_IN_DAY);
  if (status.type === "break") {
    const pause = getTimeBoxBreakRanges(item.startTime!, item.endTime!, item.breakDurations).find((range) => start + range.endOffset === end);
    start += pause?.startOffset ?? 0;
  }
  return { start: at(day, start), end: at(day, end), endTime: minutesToTime(end % MINUTES_IN_DAY) };
}

function at(day: string, minutes: number) {
  const date = parseDateKey(day);
  date.setHours(0, minutes, 0, 0);
  return date;
}
