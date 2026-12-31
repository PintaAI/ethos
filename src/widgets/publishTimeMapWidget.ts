import type { TimedItemOccurrence } from "@/components/lifeflow/TimeMapDial";
import type { TimeMapWidgetProps, TimeMapWidgetState } from "./EthosTimeMapWidget";

export type PublishTimeMapWidgetInput = Pick<TimeMapWidgetProps, "mapLabel" | "backgroundColor" | "foregroundColor" | "mutedColor" | "isDark"> & {
  /** Today first, then the days after it. */
  days: { date: string; durationLabel: string; boxes: TimedItemOccurrence[] }[];
  states: TimeMapWidgetState[];
  formatAvailable: (hours: number, minutes: number) => { full: string; compact: string };
};

/** The widget exists on iOS only. */
export function publishTimeMapWidget(_input: PublishTimeMapWidgetInput) {}
