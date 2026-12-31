import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Platform, Pressable, StyleSheet, useWindowDimensions, Vibration, View } from "react-native";
import { useKeepAwake } from "expo-keep-awake";
import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useTranslation } from "react-i18next";
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withTiming, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { AppSymbol } from "@/components/AppSymbol";
import { AppText as Text } from "@/components/AppText";
import { useAppTheme } from "@/components/provider/AppTheme";
import { useLifeFlow } from "@/data/lifeflow/LifeFlowProvider";
import type { ItemOccurrence } from "@/data/lifeflow/types";
import { formatCountdown, getBlockTimer, type TimedBlock } from "@/features/lifeflow/blockTimer";
import { alpha, brightness, inkOn } from "@/lib/color";
import { addDaysToDateKey, toDateKey } from "@/lib/date";
import { getTimeBoxDates, getTimeBoxDuration, minutesToTime } from "@/lib/timeBox";
import { ringBlockTimerAsync, startBlockTimerAlertAsync, stopBlockTimerAlertAsync } from "@/lib/timeBoxNotifications";

// Three buzzes. iOS has a fixed buzz length and reads these numbers as the time between them.
const VIBRATION = Platform.OS === "android" ? [0, 500, 400, 500, 400, 500] : [0, 900, 900];
// Coming back to a block that ended a while ago is no reason to buzz.
const LATE_MS = 3000;
// Longer blocks, like sleep, should not keep the screen on.
const KEEP_AWAKE_MINUTES = 3 * 60;
const RISE = { duration: 1100, easing: Easing.out(Easing.cubic) };

const openSchedule = () => router.dismissTo("/schedule");
const isTimed = (item: ItemOccurrence): item is ItemOccurrence & TimedBlock => item.startTime !== null && item.endTime !== null;

/** Counts down the block whose notification was tapped. */
export default function TimerScreen() {
  const { block: id } = useLocalSearchParams<{ block?: string }>();
  const { loading, today, getOccurrencesForRange } = useLifeFlow();
  if (loading) return null;
  // From yesterday, whose night block may still run.
  const blocks = getOccurrencesForRange(addDaysToDateKey(today, -1), 3).filter(isTimed);
  const block = blocks.find((item) => item.id === id);
  if (!block) return <LeaveForSchedule />;
  const { end } = getTimeBoxDates(block.date, block.startTime, block.endTime);
  const next = blocks.find((item) => {
    const { start } = getTimeBoxDates(item.date, item.startTime, item.endTime);
    return item.id !== block.id && start >= end && toDateKey(start) === toDateKey(end);
  });
  return <BlockTimerView key={block.id} block={block} next={next} />;
}

function LeaveForSchedule() {
  useEffect(openSchedule, []);
  return null;
}

function KeepAwake() {
  useKeepAwake();
  return null;
}

function BlockTimerView({ block, next }: { block: TimedBlock; next?: TimedBlock }) {
  const { t } = useTranslation();
  const { colors, isDark } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [now, setNow] = useState(() => Date.now());
  const timer = getBlockTimer(block, now);
  const [openedRunning] = useState(timer.type === "running" || timer.type === "break");
  const done = timer.type === "done";
  const paused = timer.type === "break";
  const leave = !openedRunning || timer.type === "upcoming";
  const startsAt = timer.start.getTime();
  const endsAt = timer.end.getTime();
  const { id, name, date, color, startTime, endTime } = block;

  // The screen is the timer: the block's colour sinks as time passes.
  const level = useSharedValue(0);
  const strength = useSharedValue(0);
  const solid = useSharedValue(0);
  const risen = useRef(false);
  // White text has to stay readable, so bright colours glow less in the dark.
  const tint = (isDark ? Math.min(0.75, 105 / brightness(color)) : 0.6) * (paused ? 0.6 : 1);
  useEffect(() => {
    if (done) {
      level.set(withTiming(1, RISE));
      solid.set(withTiming(1, RISE));
      return;
    }
    const target = Math.max(0, (endsAt - now - 1000) / (endsAt - startsAt));
    level.set(withTiming(target, risen.current ? { duration: 1000, easing: Easing.linear } : RISE));
    strength.set(withTiming(tint, RISE));
    risen.current = true;
  }, [done, endsAt, level, now, solid, startsAt, strength, tint]);
  const levelStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - level.get()) * height }] }));
  const tintStyle = useAnimatedStyle(() => ({ opacity: strength.get() }));
  const solidStyle = useAnimatedStyle(() => ({ opacity: solid.get() }));

  useEffect(() => {
    if (done) return;
    // Wakes up when the shown second changes.
    const timeout = setTimeout(() => setNow(Date.now()), ((endsAt - now) % 1000) || 1000);
    return () => clearTimeout(timeout);
  }, [done, endsAt, now]);

  useEffect(() => {
    if (leave) return;
    startBlockTimerAlertAsync({ id, name, date, color, startTime, endTime, breakDurations: [] })
      .catch((error) => console.warn("Failed to prepare the timer sound", error));
    return () => {
      stopBlockTimerAlertAsync().catch((error) => console.warn("Failed to cancel the timer sound", error));
    };
  }, [color, date, endTime, id, leave, name, startTime]);

  useEffect(() => {
    if (!done || leave || Date.now() - endsAt > LATE_MS) return;
    Vibration.vibrate(VIBRATION);
    AccessibilityInfo.announceForAccessibility(`${name}, ${t("timeBoxing.timerDone")}`);
    ringBlockTimerAsync().catch((error) => console.warn("Failed to ring the timer", error));
    return () => Vibration.cancel();
  }, [done, endsAt, leave, name, t]);

  if (leave) return <LeaveForSchedule />;

  const ink = done ? inkOn(color) : colors.foreground;
  const soft = alpha(ink, 0.85);
  const countdown = formatCountdown(endsAt - now);
  const clock = minutesToTime(timer.end.getHours() * 60 + timer.end.getMinutes());

  return (
    <View style={{ flex: 1, overflow: "hidden", backgroundColor: colors.background }}>
      {done ? <StatusBar style={ink === "#ffffff" ? "light" : "dark"} /> : null}
      {!done && getTimeBoxDuration(startTime, endTime) <= KEEP_AWAKE_MINUTES ? <KeepAwake /> : null}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, levelStyle]}>
        <Animated.View style={[StyleSheet.absoluteFill, tintStyle]}>
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id="tint" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={color} stopOpacity={0.85} />
                <Stop offset="0.75" stopColor={color} stopOpacity={0.2} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#tint)" />
          </Svg>
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: color }, solidStyle]} />
      </Animated.View>
      <View style={{ flex: 1, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24, paddingHorizontal: 24 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
          hitSlop={12}
          onPress={() => router.canGoBack() ? router.back() : openSchedule()}
          style={{ alignSelf: "flex-end", width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: alpha(ink, 0.08) }}
        >
          <AppSymbol name="xmark" size={14} tintColor={ink} />
        </Pressable>
        {done ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 10 }}>
            <Animated.View entering={ZoomIn.delay(350).springify().damping(13)} style={{ marginBottom: 18 }}>
              <AppSymbol name="checkmark" size={88} weight="light" tintColor={ink} />
            </Animated.View>
            <Animated.View entering={FadeIn.delay(450)} style={{ alignItems: "center", gap: 10 }}>
              <Text numberOfLines={3} style={{ color: ink, fontSize: 28, fontWeight: "600", textAlign: "center" }}>{name}</Text>
              <Text style={{ color: soft, fontSize: 17, textAlign: "center" }}>
                {next ? t("timeBoxing.nextBlockNotification", { title: next.name, startTime: next.startTime }) : t("timeBoxing.timerDone")}
              </Text>
            </Animated.View>
          </View>
        ) : (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8 }}>
            <Text numberOfLines={3} style={{ color: colors.foreground, fontSize: 22, fontWeight: "600", textAlign: "center" }}>
              {paused ? t("timeBoxing.onBreak") : name}
            </Text>
            <Text
              accessibilityRole="timer"
              adjustsFontSizeToFit
              allowFontScaling={false}
              numberOfLines={1}
              style={{ color: colors.foreground, fontSize: Math.min(width - 48, 420) / (countdown.length > 5 ? 3.9 : 3), fontWeight: "200", fontVariant: ["tabular-nums"] }}
            >
              {countdown}
            </Text>
            <Text numberOfLines={2} style={{ color: soft, fontSize: 17, textAlign: "center" }}>
              {paused ? `${t("timeBoxing.resumeNotification", { title: name })} · ${clock}` : t("timeBoxing.untilTime", { endTime: clock })}
            </Text>
          </View>
        )}
        {/* Always takes its space, so nothing jumps when the button appears. */}
        <View style={{ height: 54 }}>
          {done ? (
            <Pressable
              accessibilityRole="button"
              onPress={openSchedule}
              style={{ height: 54, alignItems: "center", justifyContent: "center", borderRadius: 27, backgroundColor: alpha(ink, 0.12) }}
            >
              <Text style={{ color: ink, fontSize: 17, fontWeight: "600" }}>{t("timeBoxing.openSchedule")}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}
