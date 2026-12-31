import { ProgressView, Text, VStack } from "@expo/ui/swift-ui";
import { containerBackground, font, foregroundStyle, frame, lineLimit, widgetURL } from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";

/** Leave a field out instead of passing null or undefined: iOS cannot store those. */
export type NowWidgetProps = {
  label: string;
  title: string;
  /** Everything in one line, for the spot above the clock. */
  inline: string;
  /** Milliseconds; present while a block or a break runs. */
  startsAt?: number;
  endsAt?: number;
};

// Without a title the app has not been opened yet, so nothing is stored.
function NowWidget(props: NowWidgetProps, environment: WidgetEnvironment) {
  "widget";
  const root = [containerBackground("clear", "widget"), widgetURL("ethos://schedule")];
  if (!props.title) return <Text modifiers={root}>Ethos</Text>;
  if (environment.widgetFamily === "accessoryInline") return <Text modifiers={root}>{props.inline}</Text>;
  const running = props.startsAt !== undefined && props.endsAt !== undefined;
  return (
    <VStack alignment="leading" spacing={1} modifiers={[frame({ maxWidth: Infinity, alignment: "leading" }), ...root]}>
      <Text modifiers={[font({ size: 12 }), foregroundStyle({ type: "hierarchical", style: "secondary" }), lineLimit(1)]}>
        {props.label}
      </Text>
      <Text modifiers={[font({ size: 16, weight: "bold" }), lineLimit(running ? 1 : 2)]}>{props.title}</Text>
      {running ? (
        <ProgressView
          timerInterval={{ lower: new Date(props.startsAt!), upper: new Date(props.endsAt!) }}
          modifiers={[font({ size: 11 })]}
        />
      ) : null}
    </VStack>
  );
}

export default createWidget<NowWidgetProps>("EthosNowWidget", NowWidget);
