import type { ItemOccurrence } from "@/data/lifeflow/types";
import { addDaysToDateKey, getMondayOfWeek, parseDateKey, toDateKey } from "../../lib/date.ts";
import { getTimeBoxDuration, timeToMinutes } from "../../lib/timeBox.ts";

const MINUTES_IN_DAY = 24 * 60;
const DAYS_IN_WEEK = 7;
const DEFAULT_FROM_HOUR = 6;
const DEFAULT_TO_HOUR = 22;
const TAP_HEIGHT = 32;

export type WeekSegment = {
  item: ItemOccurrence;
  startMinutes: number;
  endMinutes: number;
  lane: number;
  laneCount: number;
  /** The part after midnight of a block that started the day before. */
  continued: boolean;
};

export type WeekDay = { date: string; segments: WeekSegment[]; untimedEvents: ItemOccurrence[] };
export type WeekGrid = { days: WeekDay[]; fromHour: number; toHour: number };
export type PlacedSegment = WeekSegment & { top: number; height: number; hitTop: number; hitBottom: number };

export function weekRange(date: string): { start: string; days: 7 } {
  return { start: toDateKey(getMondayOfWeek(parseDateKey(date))), days: DAYS_IN_WEEK };
}

function assignLanes(segments: Omit<WeekSegment, "lane" | "laneCount">[]): WeekSegment[] {
  const result: WeekSegment[] = [];
  let group: WeekSegment[] = [];
  let laneEnds: number[] = [];
  const closeGroup = () => {
    for (const segment of group) segment.laneCount = laneEnds.length;
    result.push(...group);
    group = [];
    laneEnds = [];
  };

  for (const segment of [...segments].sort((first, second) =>
    first.startMinutes - second.startMinutes || second.endMinutes - first.endMinutes)) {
    if (laneEnds.every((end) => end <= segment.startMinutes)) closeGroup();
    const freeLane = laneEnds.findIndex((end) => end <= segment.startMinutes);
    const lane = freeLane === -1 ? laneEnds.length : freeLane;
    laneEnds[lane] = segment.endMinutes;
    group.push({ ...segment, lane, laneCount: 1 });
  }
  closeGroup();
  return result;
}

/** `occurrences` runs from the day before `weekStart`, whose overnight blocks end on Monday. */
export function buildWeekGrid(weekStart: string, occurrences: ItemOccurrence[]): WeekGrid {
  const dates = Array.from({ length: DAYS_IN_WEEK }, (_, index) => addDaysToDateKey(weekStart, index));
  const parts = new Map(dates.map((date) => [date, [] as Omit<WeekSegment, "lane" | "laneCount">[]]));
  let fromHour = DEFAULT_FROM_HOUR;
  let toHour = DEFAULT_TO_HOUR;
  const add = (date: string, item: ItemOccurrence, startMinutes: number, endMinutes: number, continued: boolean) => {
    const day = parts.get(date);
    if (!day) return;
    day.push({ item, startMinutes, endMinutes, continued });
    fromHour = Math.min(fromHour, Math.floor(startMinutes / 60));
    toHour = Math.max(toHour, Math.ceil(endMinutes / 60));
  };

  for (const item of occurrences) {
    if (item.startTime === null || item.endTime === null) continue;
    const start = timeToMinutes(item.startTime);
    const end = start + getTimeBoxDuration(item.startTime, item.endTime);
    add(item.date, item, start, Math.min(end, MINUTES_IN_DAY), false);
    if (end > MINUTES_IN_DAY) add(addDaysToDateKey(item.date, 1), item, 0, end - MINUTES_IN_DAY, true);
  }

  return {
    days: dates.map((date) => ({
      date,
      segments: assignLanes(parts.get(date)!),
      untimedEvents: occurrences.filter((item) => item.date === date && item.kind === "event" && item.startTime === null),
    })),
    fromHour,
    toHour,
  };
}

function sharesWidth(first: WeekSegment, second: WeekSegment) {
  return first.lane * second.laneCount < (second.lane + 1) * first.laneCount
    && second.lane * first.laneCount < (first.lane + 1) * second.laneCount;
}

/**
 * Positions in points for one day. A block below `minHeight` first grows into the
 * free time around it, then takes the start of a following block that is long
 * enough to give some away, so short blocks stay visible without narrowing others.
 */
export function placeSegments(
  segments: WeekSegment[],
  { fromHour, toHour, hourHeight, minHeight }: { fromHour: number; toHour: number; hourHeight: number; minHeight: number },
): PlacedSegment[] {
  const toPoints = (minutes: number) => (minutes / 60 - fromHour) * hourHeight;
  const gridHeight = (toHour - fromHour) * hourHeight;
  const placed: PlacedSegment[] = [];

  for (const segment of segments) {
    const end = toPoints(segment.endMinutes);
    const previousEnd = Math.max(0, ...placed
      .filter((other) => other.endMinutes <= segment.startMinutes && sharesWidth(other, segment))
      .map((other) => other.top + other.height));
    const nextStart = Math.min(gridHeight, ...segments
      .filter((other) => other !== segment && other.startMinutes >= segment.endMinutes && sharesWidth(other, segment))
      .map((other) => toPoints(other.startMinutes)));

    let top = Math.max(toPoints(segment.startMinutes), Math.min(previousEnd, end - minHeight));
    let bottom = Math.max(end, Math.min(top + minHeight, nextStart));
    if (bottom - top < minHeight) top = Math.min(top, Math.max(previousEnd, bottom - minHeight));
    if (bottom - top < minHeight) {
      bottom = Math.min(gridHeight, top + minHeight);
      top = bottom - minHeight;
    }
    placed.push({ ...segment, top, height: bottom - top, hitTop: 0, hitBottom: 0 });
  }

  // Neighbours split the gap between them, so no hit area reaches into another block.
  return placed.map((segment) => {
    const bottom = segment.top + segment.height;
    const wanted = Math.max(0, (TAP_HEIGHT - segment.height) / 2);
    const neighbours = placed.filter((other) => other !== segment && sharesWidth(other, segment));
    const gapAbove = Math.min(...neighbours.filter((other) => other.startMinutes < segment.startMinutes)
      .map((other) => segment.top - other.top - other.height));
    const gapBelow = Math.min(...neighbours.filter((other) => other.startMinutes > segment.startMinutes)
      .map((other) => other.top - bottom));
    return {
      ...segment,
      hitTop: Math.max(0, Math.min(wanted, gapAbove / 2)),
      hitBottom: Math.max(0, Math.min(wanted, gapBelow / 2)),
    };
  });
}
