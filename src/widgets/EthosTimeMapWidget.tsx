import { Text } from "@expo/ui/swift-ui";
import { createWidget } from "expo-widgets";

export type TimeMapWidgetBox = {
  id: string;
  title: string;
  startTime: string;
  endTime: string;
  breakDurations: number[];
  color: string;
  completed: boolean;
};

export type TimeMapWidgetAvailableRange = {
  start: number;
  duration: number;
  fullLabel: string;
  compactLabel: string;
};

export type TimeMapWidgetDay = {
  date: string;
  durationLabel: string;
  boxes: TimeMapWidgetBox[];
  availableRanges: TimeMapWidgetAvailableRange[];
};

/** What the middle of the dial says from `timestamp` on. Leave a field out instead of passing null. */
export type TimeMapWidgetState = {
  timestamp: number;
  status: string;
  title: string;
  detail?: string;
  color?: string;
};

export type TimeMapWidgetProps = TimeMapWidgetDay & {
  days: TimeMapWidgetDay[];
  states: TimeMapWidgetState[];
  mapLabel: string;
  backgroundColor: string;
  foregroundColor: string;
  mutedColor: string;
  isDark: boolean;
};

function TimeMapWidgetBridge() {
  "widget";
  // The config plugin replaces this widget's generated entry view with native SwiftUI.
  return <Text>Time Map</Text>;
}

export default createWidget<TimeMapWidgetProps>("EthosTimeMapWidget", TimeMapWidgetBridge);
