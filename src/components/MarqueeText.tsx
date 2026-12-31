import { useEffect, useState } from "react";
import { View, type TextProps } from "react-native";
import { useIsFocused } from "expo-router";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming } from "react-native-reanimated";

import { AppText as Text } from "@/components/AppText";

const GAP = 32;
const POINTS_PER_SECOND = 32;
const PAUSE_MS = 1500;
// Room for a name of any length, so it is measured without wrapping.
const TRACK_WIDTH = 10_000;

/** One line of text that stays still when it fits and runs past when it does not. */
export function MarqueeText({ children, maxWidth, ...props }: Omit<TextProps, "children"> & { children: string; maxWidth: number; className?: string }) {
  const reducedMotion = useReducedMotion();
  const focused = useIsFocused();
  const [textWidth, setTextWidth] = useState(0);
  const offset = useSharedValue(0);
  const overflows = textWidth > maxWidth + 0.5;
  const running = overflows && focused && !reducedMotion;
  const distance = textWidth + GAP;

  useEffect(() => {
    offset.set(0);
    if (!running) return;
    // The second copy ends where the first began, so the jump back is invisible.
    offset.set(withRepeat(
      withDelay(PAUSE_MS, withTiming(-distance, { duration: (distance / POINTS_PER_SECOND) * 1000, easing: Easing.linear })),
      -1,
    ));
    return () => cancelAnimation(offset);
  }, [children, distance, offset, running]);

  const trackStyle = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }));

  if (reducedMotion) {
    return <Text {...props} numberOfLines={1} style={[props.style, { maxWidth }]}>{children}</Text>;
  }

  return (
    <View
      accessible
      accessibilityLabel={children}
      style={{ width: textWidth > 0 ? Math.min(Math.ceil(textWidth), maxWidth) : maxWidth, overflow: "hidden", opacity: textWidth > 0 ? 1 : 0 }}
    >
      <Animated.View style={[{ flexDirection: "row", width: TRACK_WIDTH, gap: GAP }, trackStyle]}>
        <Text {...props} numberOfLines={1} onLayout={(event) => setTextWidth(event.nativeEvent.layout.width)}>{children}</Text>
        {overflows ? <Text {...props} numberOfLines={1}>{children}</Text> : null}
      </Animated.View>
    </View>
  );
}
