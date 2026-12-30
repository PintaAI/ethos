import type { ItemOccurrence } from "@/data/lifeflow/types";
import { getTimeBoxDuration, minutesToTime, timeToMinutes } from "../../lib/timeBox.ts";

const MINUTES_IN_DAY = 24 * 60;
// Free time is only worth offering while people plan to be awake.
const FREE_FROM = 7 * 60;
const FREE_UNTIL = 22 * 60;
const MINIMUM_FREE_MINUTES = 30;
const NEW_BLOCK_MINUTES = 60;

export type DayTimelineRow =
  | { type: "block"; key: string; item: ItemOccurrence; continued: boolean; status: "past" | "now" | "upcoming" | null; remaining: number; progress: number }
  | { type: "free"; key: string; startTime: string; endTime: string; minutes: number }
  | { type: "now"; key: string; time: string };

/**
 * Rows for one day in time order. `nowMinutes` is null unless the day is today;
 * `offerFree` adds the open slots between blocks.
 */
export function buildDayTimeline(
  occurrences: ItemOccurrence[],
  continued: ItemOccurrence[],
  nowMinutes: number | null,
  offerFree: boolean,
): { allDay: ItemOccurrence[]; rows: DayTimelineRow[] } {
  const blocks = [
    ...continued.map((item) => ({ item, continued: true, start: 0, end: timeToMinutes(item.endTime!) })),
    ...occurrences.filter((item) => item.startTime !== null && item.endTime !== null).map((item) => {
      const start = timeToMinutes(item.startTime!);
      return { item, continued: false, start, end: start + getTimeBoxDuration(item.startTime!, item.endTime!) };
    }),
  ].sort((first, second) => first.start - second.start || first.end - second.end);

  const rows: (DayTimelineRow & { at: number })[] = blocks.map((block) => {
    const status = nowMinutes === null ? null
      : block.end <= nowMinutes ? "past" as const : block.start <= nowMinutes ? "now" as const : "upcoming" as const;
    const duration = getTimeBoxDuration(block.item.startTime!, block.item.endTime!);
    const remaining = status === "now" ? block.end - nowMinutes! : 0;
    return {
      type: "block", key: `${block.item.id}|${block.item.date}`, at: block.start, item: block.item, continued: block.continued, status,
      remaining, progress: status === "now" && duration > 0 ? 1 - remaining / duration : 0,
    };
  });

  if (offerFree && blocks.length > 0) {
    // Past time cannot be planned any more; start at the next quarter hour.
    let cursor = Math.max(FREE_FROM, nowMinutes === null ? 0 : Math.ceil(nowMinutes / 15) * 15);
    for (const next of [...blocks, { start: FREE_UNTIL, end: MINUTES_IN_DAY }]) {
      const until = Math.min(next.start, FREE_UNTIL);
      if (until - cursor >= MINIMUM_FREE_MINUTES) {
        rows.push({
          type: "free", key: `free-${cursor}`, at: cursor, minutes: until - cursor, startTime: minutesToTime(cursor),
          endTime: minutesToTime(Math.min(cursor + NEW_BLOCK_MINUTES, until)),
        });
      }
      cursor = Math.max(cursor, next.end);
    }
  }
  if (nowMinutes !== null && blocks.length > 0 && !rows.some((row) => row.type === "block" && row.status === "now")) {
    rows.push({ type: "now", key: "now", at: nowMinutes, time: minutesToTime(nowMinutes) });
  }
  const order = { now: 0, block: 1, free: 2 };
  rows.sort((first, second) => first.at - second.at || order[first.type] - order[second.type]);
  return { allDay: occurrences.filter((item) => item.startTime === null), rows };
}
