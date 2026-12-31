import { Capsule, HStack, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import { background, containerBackground, font, foregroundStyle, frame, layoutPriority, lineLimit, monospacedDigit, opacity, padding, widgetURL } from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";

/** Leave a field out instead of passing null or undefined: iOS cannot store those. */
export type ScheduleListRow = {
  time: string;
  title: string;
  color: string;
  past: boolean;
  /** Present on the block that runs now. */
  until?: string;
};

export type ScheduleListWidgetProps = {
  day: string;
  emptyLabel: string;
  rows: ScheduleListRow[];
  backgroundColor: string;
  foregroundColor: string;
  mutedColor: string;
};

// Without rows in the props the app has not been opened yet, so nothing is stored.
function ScheduleListWidget(props: ScheduleListWidgetProps, environment: WidgetEnvironment) {
  "widget";
  const rows = props.rows ?? [];
  const backgroundColor = props.backgroundColor ?? "#FFFFFF";
  const foreground = foregroundStyle(props.foregroundColor ?? "#000000");
  const muted = foregroundStyle(props.mutedColor ?? "#64748B");
  const capacity = environment.widgetFamily === "systemLarge" ? 10 : 4;
  const current = rows.findIndex((row) => !row.past);
  // Finished blocks only fill space the coming ones do not need.
  const start = Math.min(current < 0 ? rows.length : current, Math.max(0, rows.length - capacity));
  const visible = rows.slice(start, start + capacity);
  const hidden = rows.length - start - visible.length;
  return (
    <VStack
      alignment="leading"
      spacing={6}
      modifiers={[
        frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: "topLeading" }),
        // iOS 16 has neither margins nor a container background. Later versions shade the
        // container, so painting the colour here again would show up as a box.
        ...(environment.widgetContentMargins ? [] : [padding({ all: 16 }), background(backgroundColor)]),
        containerBackground(backgroundColor, "widget"),
        widgetURL("ethos://schedule"),
      ]}
    >
      <HStack>
        <Text modifiers={[font({ size: 13, weight: "bold" }), foreground, lineLimit(1)]}>{props.day ?? "Ethos"}</Text>
        <Spacer />
        {hidden > 0 ? <Text modifiers={[font({ size: 12, weight: "semibold" }), muted]}>{`+${hidden}`}</Text> : null}
      </HStack>
      {props.rows && rows.length === 0 ? <Text modifiers={[font({ size: 14 }), muted]}>{props.emptyLabel}</Text> : null}
      {visible.map((row) => (
        <HStack key={`${row.time}-${row.title}`} spacing={8} modifiers={[opacity(row.past ? 0.45 : 1)]}>
          <Text modifiers={[font({ size: 13, weight: row.until ? "bold" : "regular" }), monospacedDigit(), row.until ? foreground : muted, frame({ width: 40, alignment: "leading" })]}>
            {row.time}
          </Text>
          <Capsule modifiers={[foregroundStyle(row.color), frame({ width: 4, height: 18 })]} />
          <Text modifiers={[font({ size: 14, weight: row.until ? "bold" : "medium" }), foreground, lineLimit(1)]}>{row.title}</Text>
          <Spacer />
          {row.until ? <Text modifiers={[font({ size: 12 }), muted, lineLimit(1), layoutPriority(1)]}>{row.until}</Text> : null}
        </HStack>
      ))}
    </VStack>
  );
}

export default createWidget<ScheduleListWidgetProps>("EthosScheduleListWidget", ScheduleListWidget);
