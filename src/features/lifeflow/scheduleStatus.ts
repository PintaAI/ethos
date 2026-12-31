import type { ItemOccurrence } from "@/data/lifeflow/types";
import { getTimeBoxBreakRanges, getTimeBoxDuration, timeToMinutes } from "../../lib/timeBox.ts";
import { buildDayTimeline, type DayTimelineRow } from "./dayTimeline.ts";

type BlockRow = Extract<DayTimelineRow, { type: "block" }>;

export type ScheduleStatus =
  /** `minutes` is what is left of the block, or of the break it is in. */
  | { type: "running" | "break"; item: ItemOccurrence; minutes: number }
  /** `minutes` is how long until the block starts. */
  | { type: "next"; item: ItemOccurrence; minutes: number }
  | { type: "done" }
  | { type: "free" };

/** What the schedule says about this very moment. */
export function getScheduleStatus(occurrences: ItemOccurrence[], continued: ItemOccurrence[], nowMinutes: number): ScheduleStatus {
  const blocks = buildDayTimeline(occurrences, continued, nowMinutes, false).rows
    .filter((row): row is BlockRow => row.type === "block");
  // Of overlapping blocks, the one that started last is the one being done.
  const running = blocks.filter((row) => row.status === "now").at(-1);
  if (running) {
    const { item, remaining } = running;
    const elapsed = getTimeBoxDuration(item.startTime!, item.endTime!) - remaining;
    const pause = getTimeBoxBreakRanges(item.startTime!, item.endTime!, item.breakDurations)
      .find((range) => range.startOffset <= elapsed && elapsed < range.endOffset);
    return pause
      ? { type: "break", item, minutes: pause.endOffset - elapsed }
      : { type: "running", item, minutes: remaining };
  }
  const next = blocks.find((row) => row.status === "upcoming");
  if (next) return { type: "next", item: next.item, minutes: timeToMinutes(next.item.startTime!) - nowMinutes };
  return { type: blocks.length > 0 ? "done" : "free" };
}
