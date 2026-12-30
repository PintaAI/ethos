import { getTimeBoxDuration, minutesToTime, timeToMinutes } from "../../lib/timeBox.ts";

export type DialRange = { startTime: string; endTime: string };
export type DialDragMode = "start" | "end" | "range";

const MINUTES_IN_DAY = 24 * 60;
export const SNAP_MINUTES = 15;

/** Range after dragging from one point of the dial to another; unchanged below half a step. */
export function dragDialRange(mode: DialDragMode, origin: DialRange, fromMinutes: number, toMinutes: number): DialRange {
  let delta = toMinutes - fromMinutes;
  if (delta > MINUTES_IN_DAY / 2) delta -= MINUTES_IN_DAY;
  if (delta < -MINUTES_IN_DAY / 2) delta += MINUTES_IN_DAY;
  const steps = Math.round(delta / SNAP_MINUTES) * SNAP_MINUTES;
  if (steps === 0) return origin;
  if (mode === "range") {
    return {
      startTime: minutesToTime(timeToMinutes(origin.startTime) + steps),
      endTime: minutesToTime(timeToMinutes(origin.endTime) + steps),
    };
  }
  const key = mode === "start" ? "startTime" : "endTime";
  const other = mode === "start" ? origin.endTime : origin.startTime;
  const snapped = minutesToTime(Math.round((timeToMinutes(origin[key]) + delta) / SNAP_MINUTES) * SNAP_MINUTES);
  // A block never collapses to zero length.
  const time = snapped === other
    ? minutesToTime(timeToMinutes(other) + (mode === "start" ? -SNAP_MINUTES : SNAP_MINUTES))
    : snapped;
  return { ...origin, [key]: time };
}

export function sameDialRange(first: DialRange, second: DialRange) {
  return first.startTime === second.startTime && first.endTime === second.endTime;
}

/** Blocks under a point, or the nearest one when a short block was narrowly missed. */
export function boxesNearMinutes<T extends DialRange>(boxes: T[], minutes: number, tolerance: number): T[] {
  const distances = boxes.map((box) => {
    const duration = getTimeBoxDuration(box.startTime, box.endTime);
    const offset = (minutes - timeToMinutes(box.startTime) + MINUTES_IN_DAY) % MINUTES_IN_DAY;
    return { box, distance: offset <= duration ? 0 : Math.min(offset - duration, MINUTES_IN_DAY - offset) };
  });
  const inside = distances.filter((value) => value.distance === 0);
  // Later blocks are drawn on top, so they come first.
  if (inside.length > 0) return inside.reverse().map((value) => value.box);
  const nearest = distances.sort((first, second) => first.distance - second.distance)[0];
  return nearest && nearest.distance <= tolerance ? [nearest.box] : [];
}
