import { Circle, HStack, ProgressView, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import { background, containerBackground, font, foregroundStyle, frame, lineLimit, monospacedDigit, padding, tint, widgetURL } from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";

/** Leave a field out instead of passing null or undefined: iOS cannot store those. */
export type NowWidgetProps = {
  status: string;
  title: string;
  /** When the block ends or starts. */
  detail?: string;
  color?: string;
  /** Everything in one line, for the spot above the clock. */
  inline: string;
  /** Milliseconds; present while a block or a break runs. */
  startsAt?: number;
  endsAt?: number;
  backgroundColor: string;
  foregroundColor: string;
  mutedColor: string;
};

// Without a title the app has not been opened yet, so nothing is stored.
function NowWidget(props: NowWidgetProps, environment: WidgetEnvironment) {
  "widget";
  const small = environment.widgetFamily === "systemSmall";
  const backgroundColor = small ? props.backgroundColor ?? "#FFFFFF" : "clear";
  const root = [
    // iOS 16 has neither margins nor a container background. Later versions shade the
    // container, so painting the colour here again would show up as a box.
    ...(small && !environment.widgetContentMargins ? [padding({ all: 16 }), background(backgroundColor)] : []),
    containerBackground(backgroundColor, "widget"),
    widgetURL("ethos://schedule"),
  ];
  if (!props.title) return <Text modifiers={[...(small ? [foregroundStyle("#000000")] : []), ...root]}>Ethos</Text>;
  if (environment.widgetFamily === "accessoryInline") return <Text modifiers={root}>{props.inline}</Text>;
  const running = props.startsAt !== undefined && props.endsAt !== undefined;
  if (small) {
    const foreground = foregroundStyle(props.foregroundColor);
    const muted = foregroundStyle(props.mutedColor);
    return (
      <VStack alignment="leading" spacing={4} modifiers={[frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: "topLeading" }), ...root]}>
        <HStack spacing={6}>
          {props.color ? <Circle modifiers={[foregroundStyle(props.color), frame({ width: 8, height: 8 })]} /> : null}
          <Text modifiers={[font({ size: 12, weight: "semibold" }), muted, lineLimit(1)]}>{props.status}</Text>
        </HStack>
        <Text modifiers={[font({ size: 18, weight: "heavy" }), foreground, lineLimit(running ? 2 : 3)]}>{props.title}</Text>
        <Spacer />
        {running ? (
          <ProgressView
            timerInterval={{ lower: new Date(props.startsAt!), upper: new Date(props.endsAt!) }}
            modifiers={[font({ size: 15, weight: "semibold" }), monospacedDigit(), foreground, tint(props.color ?? props.foregroundColor)]}
          />
        ) : null}
        {props.detail ? <Text modifiers={[font({ size: 12 }), muted, lineLimit(1)]}>{props.detail}</Text> : null}
      </VStack>
    );
  }
  return (
    <VStack alignment="leading" spacing={1} modifiers={[frame({ maxWidth: Infinity, alignment: "leading" }), ...root]}>
      <Text modifiers={[font({ size: 12 }), foregroundStyle({ type: "hierarchical", style: "secondary" }), lineLimit(1)]}>
        {props.detail ? `${props.status} · ${props.detail}` : props.status}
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
