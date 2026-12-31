import type { ItemOccurrence } from "@/data/lifeflow/types";
import { getTimeBoxBreakRanges, getTimeBoxDates } from "../../lib/timeBox.ts";

export type TimedBlock = Pick<ItemOccurrence, "id" | "name" | "date" | "color" | "breakDurations"> & { startTime: string; endTime: string };

/** `start` and `end` belong to the block, or to the break while one runs. */
export type BlockTimer = { type: "upcoming" | "running" | "break" | "done"; start: Date; end: Date };

export function getBlockTimer(block: TimedBlock, now: number): BlockTimer {
  const { start, end } = getTimeBoxDates(block.date, block.startTime, block.endTime);
  if (now < start.getTime()) return { type: "upcoming", start, end };
  if (now >= end.getTime()) return { type: "done", start, end };
  for (const pause of getTimeBoxBreakRanges(block.startTime, block.endTime, block.breakDurations)) {
    const from = new Date(start);
    from.setMinutes(from.getMinutes() + pause.startOffset);
    const until = new Date(start);
    until.setMinutes(until.getMinutes() + pause.endOffset);
    if (now >= from.getTime() && now < until.getTime()) return { type: "break", start: from, end: until };
  }
  return { type: "running", start, end };
}

/** Counts down as 1:05:09 or 05:09 and only reaches zero when the time is up. */
export function formatCountdown(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const pad = (value: number) => String(value).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  const rest = `${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
  return hours > 0 ? `${hours}:${rest}` : rest;
}

/** The block a tapped notification should count down, or null when it is not about a running block. */
export function timerBlockId(data: Record<string, unknown> | null | undefined) {
  if (data?.kind !== "item-occurrence-reminder" || data.event === "end") return null;
  return typeof data.occurrenceId === "string" ? data.occurrenceId : null;
}
