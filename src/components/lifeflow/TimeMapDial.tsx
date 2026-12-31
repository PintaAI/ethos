import { useEffect, useRef, useState } from "react";
import * as Haptics from "expo-haptics";
import { Pressable, useWindowDimensions, View, type AccessibilityActionEvent } from "react-native";
import Svg, { Circle, G, Line, Path, Text as SvgText, TextPath } from "react-native-svg";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { AppText as Text } from "@/components/AppText";
import { MarqueeText } from "@/components/MarqueeText";
import { boxesNearMinutes, dragDialRange, sameDialRange, SNAP_MINUTES, type DialDragMode, type DialRange } from "@/components/lifeflow/dialDrag";
import { useAppTheme } from "@/components/provider/AppTheme";
import type { ItemOccurrence } from "@/data/lifeflow/types";
import { alpha } from "@/lib/color";
import { getTimeBoxDuration, getTimeBoxFocusDuration, getTimeBoxFocusRanges, timeToMinutes } from "@/lib/timeBox";

type TimeMapDialProps = {
  boxes: TimedItemOccurrence[];
  /** Minutes since midnight, or null when the dial does not show today. */
  nowMinutes: number | null;
  selectedId: string | null;
  /** Shown in the middle while no block is selected. */
  summary: { label: string; title: string; detail?: string; color?: string | null };
  hint?: string;
  /** The one thing to do with the selected block. */
  action?: { label: string; onPress: () => void };
  onUpdateBox?: (box: TimedItemOccurrence, startTime: string, endTime: string) => Promise<boolean>;
  onSelect: (id: string | null) => void;
  onInteractionChange?: (active: boolean) => void;
};
export type TimedItemOccurrence = ItemOccurrence & { startTime: string; endTime: string };

const MINUTES_IN_DAY = 24 * 60;
const LONG_PRESS_MS = 300;
const TAP_SLOP = 10;
// A finger resting on a held block trembles; that must not move it.
const DRAG_SLOP = 6;
// Forgiveness for hitting a short block, about 12 points along the ring.
const TAP_TOLERANCE_MINUTES = 20;
const HANDLE_TOUCH_RADIUS = 28;
const END_HANDLE_OFFSET_MINUTES = 10;
const REVERSED_LABEL_RADIUS_OFFSET = 5;
const BLOCK_LABEL_RADIUS_OFFSET = -6;
const BLOCK_CORNER_RADIUS = 4;
const centerText = { maxFontSizeMultiplier: 1.1 };

export const TIME_BOX_COLORS = ["#5B8CFF", "#FF9F43", "#2ECF8F", "#E76BA7", "#9B7EDE", "#35B8C8"];

export function getTimeBoxColor(id: string) {
  const colorIndex = Array.from(id).reduce((hash, character) => hash + character.charCodeAt(0), 0);
  return TIME_BOX_COLORS[colorIndex % TIME_BOX_COLORS.length];
}

function pointForMinutes(minutes: number, radius: number, center: number) {
  const angle = (minutes / MINUTES_IN_DAY) * Math.PI * 2 - Math.PI / 2;
  return { x: center + Math.cos(angle) * radius, y: center + Math.sin(angle) * radius };
}

function minutesForPoint(x: number, y: number, center: number) {
  const angle = (Math.atan2(y - center, x - center) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2);
  return (angle / (Math.PI * 2)) * MINUTES_IN_DAY;
}

function labelArcPath(start: number, duration: number, radius: number, center: number, reversedRadiusOffset = 0) {
  const end = (start + duration) % MINUTES_IN_DAY;
  const midpoint = (start + duration / 2) % MINUTES_IN_DAY;
  const reverse = midpoint > 6 * 60 && midpoint < 18 * 60;
  const labelRadius = radius + (reverse ? reversedRadiusOffset : 0);
  const from = pointForMinutes(reverse ? end : start, labelRadius, center);
  const to = pointForMinutes(reverse ? start : end, labelRadius, center);
  return `M ${from.x} ${from.y} A ${labelRadius} ${labelRadius} 0 ${duration > MINUTES_IN_DAY / 2 ? 1 : 0} ${reverse ? 0 : 1} ${to.x} ${to.y}`;
}

function blockArcPath(start: number, duration: number, radius: number, width: number, center: number) {
  const outerRadius = radius + width / 2;
  const innerRadius = radius - width / 2;
  const sweep = (duration / MINUTES_IN_DAY) * Math.PI * 2;
  const cornerRadius = Math.min(BLOCK_CORNER_RADIUS, innerRadius * sweep / 4, width / 2);
  const outerInsetMinutes = cornerRadius / outerRadius / (Math.PI * 2) * MINUTES_IN_DAY;
  const innerInsetMinutes = cornerRadius / innerRadius / (Math.PI * 2) * MINUTES_IN_DAY;
  const end = start + duration;
  const outerStart = pointForMinutes(start + outerInsetMinutes, outerRadius, center);
  const outerEnd = pointForMinutes(end - outerInsetMinutes, outerRadius, center);
  const endOuterCorner = pointForMinutes(end, outerRadius, center);
  const endOuterCap = pointForMinutes(end, outerRadius - cornerRadius, center);
  const endInnerCap = pointForMinutes(end, innerRadius + cornerRadius, center);
  const endInnerCorner = pointForMinutes(end, innerRadius, center);
  const innerEnd = pointForMinutes(end - innerInsetMinutes, innerRadius, center);
  const innerStart = pointForMinutes(start + innerInsetMinutes, innerRadius, center);
  const startInnerCorner = pointForMinutes(start, innerRadius, center);
  const startInnerCap = pointForMinutes(start, innerRadius + cornerRadius, center);
  const startOuterCap = pointForMinutes(start, outerRadius - cornerRadius, center);
  const startOuterCorner = pointForMinutes(start, outerRadius, center);
  const largeArc = sweep > Math.PI ? 1 : 0;

  return [
    `M ${outerStart.x} ${outerStart.y}`,
    `A ${outerRadius} ${outerRadius} 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y}`,
    `Q ${endOuterCorner.x} ${endOuterCorner.y} ${endOuterCap.x} ${endOuterCap.y}`,
    `L ${endInnerCap.x} ${endInnerCap.y}`,
    `Q ${endInnerCorner.x} ${endInnerCorner.y} ${innerEnd.x} ${innerEnd.y}`,
    `A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${innerStart.x} ${innerStart.y}`,
    `Q ${startInnerCorner.x} ${startInnerCorner.y} ${startInnerCap.x} ${startInnerCap.y}`,
    `L ${startOuterCap.x} ${startOuterCap.y}`,
    `Q ${startOuterCorner.x} ${startOuterCorner.y} ${outerStart.x} ${outerStart.y}`,
    "Z",
  ].join(" ");
}

export function formatDuration(t: TFunction, value: number) {
  const hours = Math.floor(value / 60);
  const minutes = value % 60;
  if (hours === 0) return t("timeBoxing.compactMinutes", { minutes });
  return minutes === 0 ? t("timeBoxing.compactHours", { hours }) : t("timeBoxing.compactHoursMinutes", { hours, minutes });
}

function textColorForLabel(backgroundColor: string) {
  const value = backgroundColor.replace("#", "");
  if (value.length !== 6) return "#FFFFFF";
  const red = Number.parseInt(value.slice(0, 2), 16);
  const green = Number.parseInt(value.slice(2, 4), 16);
  const blue = Number.parseInt(value.slice(4, 6), 16);
  return (red * 299 + green * 587 + blue * 114) / 1000 > 160 ? "#111827" : "#FFFFFF";
}

function getAvailableRanges(ranges: { startTime: string; endTime: string }[]) {
  const occupied = ranges.flatMap((range) => {
    const start = timeToMinutes(range.startTime);
    const end = timeToMinutes(range.endTime);
    if (start === end) return [];
    return end > start
      ? [{ start, end }]
      : [{ start, end: MINUTES_IN_DAY }, { start: 0, end }];
  }).sort((first, second) => first.start - second.start);

  if (occupied.length === 0) return [{ start: 0, duration: MINUTES_IN_DAY }];

  const merged = occupied.reduce<{ start: number; end: number }[]>((result, range) => {
    const previous = result.at(-1);
    if (previous && range.start <= previous.end) {
      previous.end = Math.max(previous.end, range.end);
    } else {
      result.push({ ...range });
    }
    return result;
  }, []);
  const available: { start: number; duration: number }[] = [];
  let cursor = 0;
  for (const range of merged) {
    if (range.start > cursor) available.push({ start: cursor, duration: range.start - cursor });
    cursor = Math.max(cursor, range.end);
  }
  if (cursor < MINUTES_IN_DAY) available.push({ start: cursor, duration: MINUTES_IN_DAY - cursor });

  const first = available[0];
  const last = available.at(-1);
  if (available.length > 1 && first.start === 0 && last && last.start + last.duration === MINUTES_IN_DAY) {
    return [
      { start: last.start, duration: last.duration + first.duration },
      ...available.slice(1, -1),
    ];
  }
  return available;
}

export function TimeMapDial({ boxes, nowMinutes, selectedId, summary, hint, action, onUpdateBox, onSelect, onInteractionChange }: TimeMapDialProps) {
  const { t } = useTranslation();
  const appTheme = useAppTheme();
  const { width } = useWindowDimensions();
  const size = Math.min(324, width - 64);
  const center = size / 2;
  const radius = size / 2 - 29;
  const circumference = 2 * Math.PI * radius;
  const trackColor = alpha(appTheme.colors.foreground, appTheme.isDark ? 0.12 : 0.09);
  const tickColor = alpha(appTheme.colors.foreground, appTheme.isDark ? 0.34 : 0.25);
  const labelColor = alpha(appTheme.colors.foreground, 0.58);
  // As large as the hour labels allow.
  const centerContentRadius = Math.min(84, radius - 45);
  const centerTextWidth = centerContentRadius * 1.72;
  // The circle cannot grow with the text, so the text follows the circle.
  const centerTextSize = Math.min(appTheme.textSize, 19) * Math.max(0.8, centerContentRadius / 84);
  const nowPosition = nowMinutes ?? 0;
  const nowLineStart = pointForMinutes(nowPosition, centerContentRadius, center);
  const nowPoint = pointForMinutes(nowPosition, radius + 5, center);
  const nowBaseStart = pointForMinutes(nowPosition - 10, radius + 15, center);
  const nowBaseEnd = pointForMinutes(nowPosition + 10, radius + 15, center);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [draftRange, setDraftRange] = useState<DialRange | null>(null);
  const drag = useRef<{ box: TimedItemOccurrence; mode: DialDragMode; origin: DialRange; range: DialRange; held: boolean; started: boolean } | null>(null);
  const touch = useRef<{ x: number; y: number; minutes: number; moved: boolean } | null>(null);
  const longPress = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (longPress.current) clearTimeout(longPress.current); }, []);
  const selectedBox = boxes.find((box) => box.id === selectedId) ?? null;
  const selectedRange = selectedBox
    ? draftRange ?? { startTime: selectedBox.startTime, endTime: selectedBox.endTime }
    : null;
  const moving = selectedBox !== null && movingId === selectedBox.id;
  const selectedColor = selectedBox ? selectedBox.color ?? getTimeBoxColor(selectedBox.id) : null;
  const selectedStartPoint = selectedRange
    ? pointForMinutes(timeToMinutes(selectedRange.startTime), radius, center)
    : null;
  const selectedEndPoint = selectedRange
    ? pointForMinutes(timeToMinutes(selectedRange.endTime) - END_HANDLE_OFFSET_MINUTES, radius, center)
    : null;
  const selectedDuration = selectedRange
    ? getTimeBoxFocusDuration(selectedRange.startTime, selectedRange.endTime, selectedBox?.breakDurations ?? [])
    : 0;
  const availableRanges = getAvailableRanges(boxes.map((box) => (
    box.id === selectedId && selectedRange ? selectedRange : box
  )));

  const handleNearPoint = (x: number, y: number) => {
    if (!moving || !selectedStartPoint || !selectedEndPoint) return null;
    const startDistance = Math.hypot(x - selectedStartPoint.x, y - selectedStartPoint.y);
    const endDistance = Math.hypot(x - selectedEndPoint.x, y - selectedEndPoint.y);
    if (Math.min(startDistance, endDistance) > HANDLE_TOUCH_RADIUS) return null;
    return startDistance <= endDistance ? "start" as const : "end" as const;
  };

  const boxesAtPoint = (x: number, y: number) =>
    Math.abs(Math.hypot(x - center, y - center) - radius) > 28
      ? []
      : boxesNearMinutes(boxes, minutesForPoint(x, y, center), TAP_TOLERANCE_MINUTES);

  const cancelLongPress = () => {
    if (longPress.current) clearTimeout(longPress.current);
    longPress.current = null;
  };

  const beginDrag = (box: TimedItemOccurrence, mode: DialDragMode, held = false) => {
    const origin = box.id === selectedId && selectedRange
      ? selectedRange
      : { startTime: box.startTime, endTime: box.endTime };
    drag.current = { box, mode, origin, range: origin, held, started: false };
    // The page must not scroll under a moving block.
    onInteractionChange?.(true);
  };

  const commitRange = async (box: TimedItemOccurrence, range: DialRange) => {
    if (!onUpdateBox || sameDialRange(range, box)) {
      setDraftRange(null);
      return;
    }
    await onUpdateBox(box, range.startTime, range.endTime);
    // The stored times now decide, also when the change was refused.
    setDraftRange((current) => (current === range ? null : current));
  };

  const adjustHandle = (handle: "start" | "end", event: AccessibilityActionEvent) => {
    if (!selectedBox || !selectedRange) return;
    const direction = event.nativeEvent.actionName === "increment" ? 1 : -1;
    const range = dragDialRange(handle, selectedRange, 0, direction * SNAP_MINUTES);
    setDraftRange(range);
    void commitRange(selectedBox, range);
  };

  const finishTouch = () => {
    cancelLongPress();
    const finished = { drag: drag.current, touch: touch.current };
    drag.current = null;
    touch.current = null;
    if (finished.drag) onInteractionChange?.(false);
    return finished;
  };

  type DialTouch = { nativeEvent: { locationX: number; locationY: number } };
  // Tap shows a block; only holding it makes it movable.
  const responderProps = {
    onStartShouldSetResponder: () => true,
    onResponderGrant: ({ nativeEvent: { locationX: x, locationY: y } }: DialTouch) => {
      touch.current = { x, y, minutes: minutesForPoint(x, y, center), moved: false };
      if (!onUpdateBox) return;
      const handle = handleNearPoint(x, y);
      if (handle && selectedBox) {
        beginDrag(selectedBox, handle);
        return;
      }
      const hits = boxesAtPoint(x, y);
      const box = hits.find((value) => value.id === selectedId) ?? hits[0];
      if (!box) return;
      if (moving && box.id === selectedId) {
        beginDrag(box, "range");
        return;
      }
      longPress.current = setTimeout(() => {
        longPress.current = null;
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        setDraftRange(null);
        setMovingId(box.id);
        onSelect(box.id);
        beginDrag(box, "range", true);
      }, LONG_PRESS_MS);
    },
    onResponderMove: ({ nativeEvent: { locationX: x, locationY: y } }: DialTouch) => {
      const started = touch.current;
      if (!started) return;
      const distance = Math.hypot(x - started.x, y - started.y);
      if (distance > TAP_SLOP) {
        started.moved = true;
        cancelLongPress();
      }
      const active = drag.current;
      if (!active || (!active.started && distance < DRAG_SLOP)) return;
      active.started = true;
      const range = dragDialRange(active.mode, active.origin, started.minutes, minutesForPoint(x, y, center));
      if (sameDialRange(range, active.range)) return;
      active.range = range;
      setDraftRange(range);
      void Haptics.selectionAsync().catch(() => {});
    },
    onResponderRelease: ({ nativeEvent: { locationX: x, locationY: y } }: DialTouch) => {
      const { drag: finished, touch: started } = finishTouch();
      if (finished && !sameDialRange(finished.range, finished.origin)) {
        void commitRange(finished.box, finished.range);
        return;
      }
      // Letting go after holding keeps the handles; only a plain tap changes the selection.
      if (!started || started.moved || finished?.held || (finished && finished.mode !== "range")) return;
      const hits = boxesAtPoint(x, y);
      // Tapping again walks through overlapping blocks, then clears the selection.
      const next = hits[hits.findIndex((box) => box.id === selectedId) + 1] ?? null;
      setMovingId(null);
      setDraftRange(null);
      onSelect(next?.id ?? null);
    },
    onResponderTerminate: () => {
      if (finishTouch().drag) setDraftRange(null);
    },
    // Until a block is held, the page may take the touch over to scroll.
    onResponderTerminationRequest: () => drag.current === null,
  };

  return (
    <View className="items-center py-3">
      <View
        accessibilityLabel={t("timeBoxing.rangeDial")}
        style={{ width: size, height: size }}
        {...responderProps}
      >
        <Svg width={size} height={size} pointerEvents="none">
          <Circle cx={center} cy={center} r={radius} fill="none" stroke={trackColor} strokeWidth={30} />

          {boxes.map((box) => {
            const range = box.id === selectedId && selectedRange ? selectedRange : box;
            const start = timeToMinutes(range.startTime);
            const duration = Math.max(1, getTimeBoxDuration(range.startTime, range.endTime));
            const arcLength = circumference * (duration / MINUTES_IN_DAY);
            const color = box.color ?? getTimeBoxColor(box.id);
            const focusRanges = getTimeBoxFocusRanges(range.startTime, range.endTime, box.breakDurations);
            const labelFits = arcLength >= Array.from(box.name).length * 6.5 + 24;
            const labelPathId = `time-box-label-${box.id.replace(/[^a-zA-Z0-9_-]/g, "")}-${start}-${duration}`;
            return (
              <G key={box.id}>
                {focusRanges.map((focusRange, index) => {
                  const blockWidth = box.id === selectedId ? 34 : 30;
                  return (
                    <Path
                      key={`${focusRange.startTime}-${index}`}
                      d={blockArcPath(
                        timeToMinutes(focusRange.startTime),
                        focusRange.duration,
                        radius,
                        blockWidth,
                        center,
                      )}
                      fill={color}
                      fillOpacity={box.completed ? 0.48 : 1}
                    />
                  );
                })}
                {labelFits ? (
                  <>
                    <Path
                      key={labelPathId}
                      id={labelPathId}
                      d={labelArcPath(
                        start,
                        duration,
                        radius + BLOCK_LABEL_RADIUS_OFFSET,
                        center,
                        REVERSED_LABEL_RADIUS_OFFSET,
                      )}
                      fill="none"
                      stroke="none"
                    />
                    <SvgText
                      key={`${labelPathId}-text`}
                      fill={textColorForLabel(color)}
                      fillOpacity={box.completed ? 0.6 : 1}
                      fontSize={11}
                      fontWeight="700"
                      letterSpacing={0.2}
                      textAnchor="middle"
                    >
                      <TextPath href={`#${labelPathId}`} startOffset="50%">{box.name}</TextPath>
                    </SvgText>
                  </>
                ) : null}
              </G>
            );
          })}

          <G pointerEvents="none">
            {Array.from({ length: 48 }, (_, index) => {
              const angle = (index / 48) * Math.PI * 2 - Math.PI / 2;
              const major = index % 6 === 0;
              const outer = radius + 11;
              const inner = outer - (major ? 10 : 5);
              return (
                <Line
                  key={index}
                  x1={center + Math.cos(angle) * inner}
                  y1={center + Math.sin(angle) * inner}
                  x2={center + Math.cos(angle) * outer}
                  y2={center + Math.sin(angle) * outer}
                  stroke={tickColor}
                  strokeWidth={major ? 2 : 1.5}
                  strokeLinecap="round"
                />
              );
            })}
          </G>

          {availableRanges.map((range, index) => {
            const hours = Math.floor(range.duration / 60);
            const minutes = range.duration % 60;
            const fullLabel = minutes === 0
              ? t("timeBoxing.availableDurationHours", { hours })
              : t("timeBoxing.availableDuration", { hours, minutes });
            const compactLabel = hours > 0 && minutes > 0
              ? t("timeBoxing.compactHoursMinutes", { hours, minutes })
              : hours > 0
                ? t("timeBoxing.compactHours", { hours })
                : t("timeBoxing.compactMinutes", { minutes });
            const labelRadius = radius + 21;
            const arcLength = 2 * Math.PI * labelRadius * (range.duration / MINUTES_IN_DAY);
            const label = arcLength >= Array.from(fullLabel).length * 5.5 + 20 ? fullLabel : compactLabel;
            if (arcLength < Array.from(label).length * 5.5 + 8) return null;
            const pathStart = range.duration === MINUTES_IN_DAY ? 12 * 60 : range.start;
            const pathDuration = Math.min(range.duration, MINUTES_IN_DAY - 1);
            const pathId = `available-label-${index}-${pathStart}-${pathDuration}`;
            return (
              <G key={pathId}>
                <Path
                  id={pathId}
                  d={labelArcPath(
                    pathStart,
                    pathDuration,
                    labelRadius,
                    center,
                    REVERSED_LABEL_RADIUS_OFFSET,
                  )}
                  fill="none"
                  stroke="none"
                />
                <SvgText
                  fill={appTheme.colors.muted}
                  fontSize={9.5}
                  fontWeight="600"
                  letterSpacing={0.3}
                  textAnchor="middle"
                >
                  <TextPath href={`#${pathId}`} startOffset="50%">{label}</TextPath>
                </SvgText>
              </G>
            );
          })}

          {moving && selectedStartPoint && selectedEndPoint && selectedColor ? (
            <>
              <Circle cx={selectedStartPoint.x} cy={selectedStartPoint.y} r={12} fill={selectedColor} stroke={appTheme.colors.background} strokeWidth={4} />
              <Circle cx={selectedEndPoint.x} cy={selectedEndPoint.y} r={12} fill={selectedColor} stroke={appTheme.colors.background} strokeWidth={4} />
            </>
          ) : null}

          {Array.from({ length: 12 }, (_, index) => index * 2).map((hour) => {
            const point = pointForMinutes(hour * 60, radius - 33, center);
            return (
              <SvgText
                key={hour}
                x={point.x}
                y={point.y + 4}
                fill={hour % 6 === 0 ? appTheme.colors.foreground : labelColor}
                fontSize={hour % 6 === 0 ? 12 : 11}
                fontWeight={hour % 6 === 0 ? "700" : "500"}
                textAnchor="middle"
              >
                {String(hour).padStart(2, "0")}
              </SvgText>
            );
          })}

          {nowMinutes !== null ? (
            <>
              <Line
                x1={nowLineStart.x}
                y1={nowLineStart.y}
                x2={nowPoint.x}
                y2={nowPoint.y}
                stroke={alpha(appTheme.colors.foreground, 0.3)}
                strokeWidth={1.5}
                strokeDasharray="3 5"
              />
              <Path
                d={`M ${nowPoint.x} ${nowPoint.y} L ${nowBaseStart.x} ${nowBaseStart.y} L ${nowBaseEnd.x} ${nowBaseEnd.y} Z`}
                fill={appTheme.colors.foreground}
                stroke={appTheme.colors.foreground}
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          ) : null}

          <Circle
            cx={center}
            cy={center}
            r={centerContentRadius}
            fill={appTheme.colors.background}
            stroke={alpha(appTheme.colors.foreground, appTheme.isDark ? 0.2 : 0.14)}
            strokeWidth={1.5}
          />
        </Svg>

        {/* Only the button takes touches: the dial reads positions relative to itself. */}
        <View pointerEvents="box-none" className="absolute inset-0 items-center justify-center gap-1.5">
          <View pointerEvents="none" className="items-center gap-0.5" style={{ maxWidth: centerTextWidth }}>
            {selectedBox && selectedRange ? (
              <>
                <MarqueeText {...centerText} maxWidth={centerTextWidth} className="font-black" style={{ fontSize: centerTextSize, color: appTheme.colors.foreground }}>
                  {selectedBox.name}
                </MarqueeText>
                <Text {...centerText} numberOfLines={1} className="font-bold" style={{ fontSize: centerTextSize * 0.75, color: appTheme.colors.foreground }}>
                  {selectedRange.startTime}–{selectedRange.endTime}
                </Text>
                <Text {...centerText} numberOfLines={1} style={{ fontSize: centerTextSize * 0.75, color: appTheme.colors.muted }}>
                  {formatDuration(t, selectedDuration)}
                </Text>
              </>
            ) : (
              <>
                <View className="flex-row items-center gap-1.5">
                  {summary.color ? <View className="h-2 w-2 rounded-full" style={{ backgroundColor: summary.color }} /> : null}
                  <Text {...centerText} numberOfLines={1} className="font-semibold" style={{ fontSize: centerTextSize * 0.75, color: appTheme.colors.muted }}>
                    {summary.label}
                  </Text>
                </View>
                <MarqueeText {...centerText} maxWidth={centerTextWidth} className="font-black" style={{ fontSize: centerTextSize * 1.1, color: appTheme.colors.foreground }}>
                  {summary.title}
                </MarqueeText>
                {summary.detail ? (
                  <Text {...centerText} numberOfLines={1} className="font-semibold" style={{ fontSize: centerTextSize * 0.85, color: appTheme.colors.foreground }}>
                    {summary.detail}
                  </Text>
                ) : null}
              </>
            )}
          </View>
          {selectedBox && action ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={6}
              onPress={action.onPress}
              className="rounded-full px-4 py-1.5"
              style={{ backgroundColor: alpha(appTheme.colors.primary, 0.12) }}
            >
              <Text {...centerText} className="font-bold" style={{ fontSize: centerTextSize * 0.85, color: appTheme.colors.primary }}>{action.label}</Text>
            </Pressable>
          ) : !selectedBox && hint ? (
            <View pointerEvents="none" style={{ maxWidth: centerContentRadius * 1.5 }}>
              <Text {...centerText} numberOfLines={2} className="text-center" style={{ color: appTheme.colors.muted, fontSize: 10 }}>
                {hint}
              </Text>
            </View>
          ) : null}
        </View>

        {selectedStartPoint && selectedRange ? (
          <View
            accessible
            pointerEvents="none"
            accessibilityRole="adjustable"
            accessibilityLabel={`${t("timeBoxing.start")}: ${selectedRange.startTime}`}
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
            onAccessibilityAction={(event) => adjustHandle("start", event)}
            className="absolute h-12 w-12"
            style={{ left: selectedStartPoint.x - 24, top: selectedStartPoint.y - 24 }}
          />
        ) : null}
        {selectedEndPoint && selectedRange ? (
          <View
            accessible
            pointerEvents="none"
            accessibilityRole="adjustable"
            accessibilityLabel={`${t("timeBoxing.end")}: ${selectedRange.endTime}`}
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
            onAccessibilityAction={(event) => adjustHandle("end", event)}
            className="absolute h-12 w-12"
            style={{ left: selectedEndPoint.x - 24, top: selectedEndPoint.y - 24 }}
          />
        ) : null}
      </View>
    </View>
  );
}
