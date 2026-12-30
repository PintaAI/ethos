import { useRef } from "react";
import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import ReanimatedSwipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import { AppSymbol } from "@/components/AppSymbol";
import { AppText as Text } from "@/components/AppText";
import { formatDuration } from "@/components/lifeflow/TimeMapDial";
import { useAppTheme } from "@/components/provider/AppTheme";
import type { ItemOccurrence } from "@/data/lifeflow/types";
import { buildDayTimeline, type DayTimelineRow } from "@/features/lifeflow/dayTimeline";
import { alpha, mix } from "@/lib/color";
import { getTimeBoxFocusDuration, isOvernightTimeBox } from "@/lib/timeBox";

type BlockRow = Extract<DayTimelineRow, { type: "block" }>;

export function ScheduleTimeline({
  occurrences,
  continued,
  nowMinutes,
  offerFree,
  selectedId,
  canComplete,
  isRecurring,
  onEdit,
  onDelete,
  onToggleHabit,
  onAdd,
}: {
  occurrences: ItemOccurrence[];
  /** Blocks from the previous day that run past midnight into this one. */
  continued: ItemOccurrence[];
  /** Minutes since midnight, or null when another day than today is shown. */
  nowMinutes: number | null;
  offerFree: boolean;
  selectedId: string | null;
  canComplete: (item: ItemOccurrence) => boolean;
  isRecurring: (item: ItemOccurrence) => boolean;
  onEdit: (item: ItemOccurrence) => void;
  onDelete: (item: ItemOccurrence) => void;
  onToggleHabit: (item: ItemOccurrence) => void;
  onAdd: (slot?: { startTime: string; endTime: string }) => void;
}) {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const openSwipeable = useRef<SwipeableMethods | null>(null);
  const { allDay, rows } = buildDayTimeline(occurrences, continued, nowMinutes, offerFree);

  const renderItem = (item: ItemOccurrence, row: BlockRow | null) => (
    <TimelineItem
      key={row?.key ?? item.id}
      item={item}
      row={row}
      selected={!row?.continued && item.id === selectedId}
      recurring={isRecurring(item)}
      onEdit={() => onEdit(item)}
      onDelete={item.kind === "event" ? () => onDelete(item) : undefined}
      onToggle={item.kind === "habit" && canComplete(item) ? () => onToggleHabit(item) : undefined}
      onSwipeOpen={(swipeable) => {
        if (openSwipeable.current !== swipeable) openSwipeable.current?.close();
        openSwipeable.current = swipeable;
      }}
    />
  );

  if (allDay.length === 0 && rows.length === 0) {
    return (
      <Pressable accessibilityRole="button" onPress={() => onAdd()} className="items-center gap-3 py-10">
        <Text className="text-center" style={{ color: theme.colors.muted }}>
          {t("timeBoxing.empty")}
        </Text>
        <Text className="font-bold" style={{ color: theme.colors.primary }}>
          + {t("timeBoxing.addHere")}
        </Text>
      </Pressable>
    );
  }

  return (
    <View className="gap-2">
      {allDay.length > 0 ? (
        <View className="gap-2 pb-2">
          <Text className="text-xs font-bold" style={{ color: theme.colors.muted }}>
            {t("lifeFlowItems.allDay")}
          </Text>
          {allDay.map((item) => renderItem(item, null))}
        </View>
      ) : null}
      {rows.map((row) => {
        if (row.type === "block") return renderItem(row.item, row);
        if (row.type === "now") {
          return (
            <View
              key={row.key}
              accessible
              accessibilityLabel={`${t("timeBoxing.now")} ${row.time}`}
              className="flex-row items-center gap-2 py-1"
            >
              <Text className="text-xs font-bold" style={{ color: theme.colors.primary }}>
                {t("timeBoxing.now")} {row.time}
              </Text>
              <View className="h-0.5 flex-1 rounded-full" style={{ backgroundColor: theme.colors.primary }} />
            </View>
          );
        }
        return (
          <Pressable
            key={row.key}
            accessibilityRole="button"
            onPress={() => onAdd(row)}
            className="flex-row items-center justify-between py-3 pl-[76px] pr-3"
          >
            <Text className="text-xs" style={{ color: theme.colors.muted }}>
              {t("timeBoxing.freeFor", { duration: formatDuration(t, row.minutes) })}
            </Text>
            <Text className="text-xs font-bold" style={{ color: theme.colors.primary }}>
              + {t("timeBoxing.addHere")}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function TimelineItem({
  item,
  row,
  selected,
  recurring,
  onEdit,
  onDelete,
  onToggle,
  onSwipeOpen,
}: {
  item: ItemOccurrence;
  /** Null for items without a time. */
  row: BlockRow | null;
  selected: boolean;
  recurring: boolean;
  onEdit: () => void;
  onDelete?: () => void;
  onToggle?: () => void;
  onSwipeOpen: (swipeable: SwipeableMethods) => void;
}) {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const swipeable = useRef<SwipeableMethods>(null);
  const active = row?.status === "now";
  const dimmed = row?.status === "past" || item.completed;
  const background = selected
    ? mix(theme.colors.primary, theme.colors.background, theme.isDark ? 0.76 : 0.88)
    : mix(theme.colors.background, theme.colors.foreground, theme.isDark ? 0.045 : 0.035);
  const details = [
    active ? `${t("timeBoxing.now")} · ${t("timeBoxing.remaining", { duration: formatDuration(t, row.remaining) })}`
      : item.startTime && item.endTime
        ? formatDuration(t, getTimeBoxFocusDuration(item.startTime, item.endTime, item.breakDurations))
        : null,
    row?.continued ? t("timeBoxing.continuesFromYesterday")
      : item.startTime && item.endTime && isOvernightTimeBox(item.startTime, item.endTime) ? t("timeBoxing.untilTomorrow") : null,
    item.kind === "habit" ? t("lifeFlowItems.habit") : item.overridden ? t("lifeFlowItems.overridden") : null,
  ].filter(Boolean).join(" · ");

  const content = (
    <View className="flex-row items-center rounded-2xl" style={{ backgroundColor: background }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[item.name, item.startTime && `${item.startTime}–${item.endTime}`, details].filter(Boolean).join(", ")}
        accessibilityHint={t("common.edit")}
        accessibilityActions={onDelete ? [{ name: "delete", label: t("common.delete") }] : undefined}
        onAccessibilityAction={(event) => { if (event.nativeEvent.actionName === "delete") onDelete?.(); }}
        onPress={onEdit}
        className="min-w-0 flex-1 flex-row items-center gap-3 p-3"
      >
        {item.startTime ? (
          <View className="w-11">
            <Text className="text-sm font-bold" style={{ color: dimmed ? theme.colors.muted : theme.colors.foreground }}>
              {item.startTime}
            </Text>
            <Text className="text-xs" style={{ color: theme.colors.muted }}>
              {item.endTime}
            </Text>
          </View>
        ) : null}
        <View className="w-1 self-stretch rounded-full" style={{ backgroundColor: item.color, opacity: dimmed ? 0.4 : 1 }} />
        <View className="min-w-0 flex-1 gap-0.5">
          <Text
            numberOfLines={2}
            className="font-semibold"
            style={{ color: dimmed ? theme.colors.muted : theme.colors.foreground }}
          >
            {item.name}
          </Text>
          {details ? (
            <Text className="text-xs" style={{ color: active ? theme.colors.primary : theme.colors.muted }}>
              {details}
            </Text>
          ) : null}
          {active ? (
            <View className="mt-1 h-1 overflow-hidden rounded-full" style={{ backgroundColor: alpha(theme.colors.foreground, 0.1) }}>
              <View className="h-1 rounded-full" style={{ width: `${Math.round(row.progress * 100)}%`, backgroundColor: item.color }} />
            </View>
          ) : null}
        </View>
        {recurring ? <AppSymbol name="repeat" size={13} tintColor={theme.colors.muted} /> : null}
      </Pressable>
      {onToggle ? (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: item.completed }}
          accessibilityLabel={t("timeBoxing.completeHabit", { title: item.name })}
          onPress={onToggle}
          className="h-12 w-12 items-center justify-center"
        >
          <View
            className="h-6 w-6 items-center justify-center rounded-full"
            style={{
              backgroundColor: item.completed ? item.color : "transparent",
              borderColor: item.completed ? item.color : alpha(theme.colors.foreground, 0.3),
              borderWidth: 1.5,
            }}
          >
            {item.completed ? <AppSymbol name="checkmark" size={12} tintColor="#fff" /> : null}
          </View>
        </Pressable>
      ) : null}
    </View>
  );

  if (!onDelete) return content;
  return (
    <ReanimatedSwipeable
      ref={swipeable}
      friction={2}
      rightThreshold={40}
      overshootRight={false}
      containerStyle={{ borderRadius: 16 }}
      onSwipeableWillOpen={() => { if (swipeable.current) onSwipeOpen(swipeable.current); }}
      renderRightActions={() => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.delete")}
          onPress={() => {
            swipeable.current?.close();
            onDelete();
          }}
          className="ml-2 w-20 items-center justify-center gap-1 rounded-2xl"
          style={{ backgroundColor: theme.colors.negative }}
        >
          <AppSymbol name="trash.fill" size={16} tintColor={theme.colors.inverseForeground} />
          <Text className="text-xs font-bold" style={{ color: theme.colors.inverseForeground }}>
            {t("common.delete")}
          </Text>
        </Pressable>
      )}
    >
      {content}
    </ReanimatedSwipeable>
  );
}
