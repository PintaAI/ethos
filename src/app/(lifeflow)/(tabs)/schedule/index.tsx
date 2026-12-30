import { useEffect, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, View, type AlertButton } from "react-native";
import * as Haptics from "expo-haptics";
import { router, Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { AppSymbol } from "@/components/AppSymbol";
import { AppSegmentedControl } from "@/components/AppSegmentedControl";
import { AppText as Text } from "@/components/AppText";
import { formatDuration, TimeMapDial } from "@/components/lifeflow/TimeMapDial";
import { useAppTheme } from "@/components/provider/AppTheme";
import { useDrawer } from "@/components/provider/DrawerContext";
import { toolbarIcons } from "@/config/toolbarIcons";
import { useLifeFlow } from "@/data/lifeflow/LifeFlowProvider";
import type { ItemOccurrence } from "@/data/lifeflow/types";
import { MonthView } from "@/features/lifeflow/MonthView";
import { monthGridRange, shiftMonth } from "@/features/lifeflow/monthGrid";
import { ScheduleTimeline } from "@/features/lifeflow/ScheduleTimeline";
import { WeekView } from "@/features/lifeflow/WeekView";
import { weekRange } from "@/features/lifeflow/weekGrid";
import { alpha } from "@/lib/color";
import { addDaysToDateKey, formatDateKey, localeFromLanguage } from "@/lib/date";
import { getTimeBoxFocusDuration, isOvernightTimeBox, timeBoxBreaksFit } from "@/lib/timeBox";
import { useLifeFlowRefresh } from "@/lib/sync/useLifeFlowRefresh";

const VIEWS = ["day", "week", "month"] as const;

export default function ScheduleScreen() {
  const { t, i18n } = useTranslation();
  const { open } = useDrawer();
  const theme = useAppTheme();
  const flow = useLifeFlow();
  const { refreshing, onRefresh } = useLifeFlowRefresh();
  const [view, setView] = useState<(typeof VIEWS)[number]>("day");
  const [date, setDate] = useState(flow.today);
  const [dialInteracting, setDialInteracting] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lastMove, setLastMove] = useState<{ startTime: string; endTime: string; undo: () => Promise<void> } | null>(null);
  const [now, setNow] = useState(() => new Date());
  const showDate = (next: string) => {
    setDate(next);
    setSelectedId(null);
    setLastMove(null);
  };
  const changeView = (next: (typeof VIEWS)[number]) => {
    setView(next);
    setSelectedId(null);
    setLastMove(null);
  };
  const openDay = (next: string) => {
    setView("day");
    showDate(next);
  };
  const step = (direction: 1 | -1) =>
    showDate(view === "month" ? shiftMonth(date, direction) : addDaysToDateKey(date, direction * (view === "week" ? 7 : 1)));
  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(interval);
  }, []);
  useEffect(() => {
    if (!lastMove) return;
    const timeout = setTimeout(() => setLastMove(null), 8000);
    return () => clearTimeout(timeout);
  }, [lastMove]);
  // Preserve a manually selected date; only screens still showing today follow midnight changes.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setDate(flow.today), [flow.today]);
  const systemItemIds = new Set(flow.items.filter((item) => item.systemType).map((item) => item.id));
  const recurringItemIds = new Set(flow.items.filter((item) => item.kind === "event" && item.recurrence).map((item) => item.id));
  const isToday = date === flow.today;
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const nowMinutes = isToday ? currentMinutes : null;
  const locale = localeFromLanguage(i18n.language);
  const occurrencesInRange = (start: string, days: number) =>
    flow.getOccurrencesForRange(start, days).filter((item) => !systemItemIds.has(item.itemId));
  const week = weekRange(date);
  const month = monthGridRange(date);
  const weekEnd = addDaysToDateKey(week.start, 6);
  const rangeLabel = view === "month"
    ? formatDateKey(date, { month: "long", year: "numeric" }, locale)
    : view === "week"
      ? `${formatDateKey(week.start, { day: "numeric", month: "short" }, locale)} – ${formatDateKey(weekEnd, { day: "numeric", month: "short", year: "numeric" }, locale)}`
      : isToday
        ? t("timeBoxing.today")
        : formatDateKey(date, { weekday: "long", day: "numeric", month: "short" }, locale);
  const occurrences = flow
    .getOccurrencesForDate(date)
    .filter((item) => item.startTime !== null || !systemItemIds.has(item.itemId));
  const timed = occurrences.filter(
    (item): item is ItemOccurrence & { startTime: string; endTime: string } =>
      item.startTime !== null && item.endTime !== null,
  );
  const continued = flow
    .getOccurrencesForDate(addDaysToDateKey(date, -1))
    .filter((item) => item.startTime !== null && item.endTime !== null && isOvernightTimeBox(item.startTime, item.endTime));
  const cancelled = flow.exceptions.filter(
    (exception) => exception.cancelled && exception.originalDate === date,
  );
  const minutes = timed.reduce(
    (sum, item) =>
      sum +
      getTimeBoxFocusDuration(
        item.startTime,
        item.endTime,
        item.breakDurations,
      ),
    0,
  );
  const askDragScope = () =>
    new Promise<"occurrence" | "series" | null>((resolve) => {
      Alert.alert(
        t("lifeFlowItems.editRecurringTitle"),
        t("lifeFlowItems.editRecurringMessage"),
        [
          { text: t("common.cancel"), style: "cancel", onPress: () => resolve(null) },
          { text: t("timeBoxing.thisOccurrence"), onPress: () => resolve("occurrence") },
          { text: t("timeBoxing.entireSeries"), onPress: () => resolve("series") },
        ],
        { cancelable: true, onDismiss: () => resolve(null) },
      );
    });
  const updateRange = async (
    item: ItemOccurrence & { startTime: string; endTime: string },
    startTime: string,
    endTime: string,
  ) => {
    if (!timeBoxBreaksFit(startTime, endTime, item.breakDurations)) {
      Alert.alert(
        t("timeBoxing.breaksDoNotFitTitle"),
        t("timeBoxing.breaksDoNotFitMessage"),
      );
      return false;
    }
    // An occurrence that was already changed keeps its own time, so changing the
    // series would not move the block the user is dragging.
    const scope = !recurringItemIds.has(item.itemId) ? "series" : item.overridden ? "occurrence" : await askDragScope();
    if (!scope) return false;
    const earlier = flow.exceptions.find(
      (value) => value.itemId === item.itemId && value.originalDate === item.originalDate,
    );
    const undo = async () => {
      if (scope === "series") {
        await flow.updateItem(item.itemId, { startTime: item.startTime, endTime: item.endTime });
      } else if (earlier?.replacement && earlier.replacementDate) {
        await flow.overrideEventOccurrence({
          itemId: item.itemId,
          originalDate: item.originalDate,
          replacementDate: earlier.replacementDate,
          replacement: earlier.replacement,
        });
      } else await flow.restoreEventOccurrence(item.itemId, item.originalDate);
    };
    try {
      if (scope === "occurrence") {
        await flow.overrideEventOccurrence({
          itemId: item.itemId,
          originalDate: item.originalDate,
          replacementDate: item.date,
          replacement: {
            kind: "event",
            name: item.name,
            color: item.color,
            startTime,
            endTime,
            notifyStart: item.notifyStart,
            notifyEnd: item.notifyEnd,
            breakDurations: item.breakDurations,
          },
        });
      } else await flow.updateItem(item.itemId, { startTime, endTime });
      setLastMove({ startTime, endTime, undo });
      return true;
    } catch (error) {
      Alert.alert(
        t("common.error"),
        error instanceof Error ? error.message : t("notes.tryAgain"),
      );
      return false;
    }
  };
  const undoMove = () => {
    const move = lastMove;
    setLastMove(null);
    void move?.undo().catch((error) =>
      Alert.alert(t("common.error"), error instanceof Error ? error.message : t("notes.tryAgain")),
    );
  };
  const toggleHabit = (item: ItemOccurrence) => {
    void Haptics.selectionAsync().catch(() => {});
    void flow.setHabitCompleted(item.itemId, item.date, !item.completed).catch((error) => {
      console.warn("Failed to update habit completion", error);
      Alert.alert(t("common.error"));
    });
  };
  const selected = timed.find((item) => item.id === selectedId);
  const edit = (item: ItemOccurrence) => {
    const parent = flow.items.find((value) => value.id === item.itemId);
    if (item.kind === "habit") {
      router.push(`/forms/habit-add?itemId=${item.itemId}`);
      return;
    }
    if (!parent?.recurrence) {
      router.push(
        `/forms/schedule-block?itemId=${item.itemId}&date=${item.date}`,
      );
      return;
    }
    const exception = flow.exceptions.find(
      (value) =>
        value.itemId === item.itemId &&
        value.originalDate === item.originalDate,
    );
    const buttons: AlertButton[] = [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("timeBoxing.thisOccurrence"),
        onPress: () =>
          router.push(
            `/forms/schedule-block?itemId=${item.itemId}&originalDate=${item.originalDate}&scope=occurrence`,
          ),
      },
      {
        text: t("timeBoxing.entireSeries"),
        onPress: () =>
          router.push(
            `/forms/schedule-block?itemId=${item.itemId}&scope=series`,
          ),
      },
    ];
    if (exception) {
      buttons.push({
        text: t("lifeFlowItems.restoreOccurrence"),
        onPress: () =>
          void flow.restoreEventOccurrence(item.itemId, item.originalDate),
      });
    }
    Alert.alert(
      t("lifeFlowItems.editRecurringTitle"),
      t("lifeFlowItems.editRecurringMessage"),
      buttons,
    );
  };
  const remove = (item: ItemOccurrence) => {
    const parent = flow.items.find((value) => value.id === item.itemId);
    if (!parent?.recurrence) {
      Alert.alert(t("common.delete"), item.name, [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.delete"),
          style: "destructive",
          onPress: () => void flow.deleteItem(item.itemId),
        },
      ]);
      return;
    }
    Alert.alert(
      t("timeBoxing.deleteRecurringTitle"),
      t("timeBoxing.deleteRecurringMessage"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("timeBoxing.thisOccurrence"),
          onPress: () =>
            void flow.cancelEventOccurrence(item.itemId, item.originalDate),
        },
        {
          text: t("timeBoxing.entireSeries"),
          style: "destructive",
          onPress: () => void flow.deleteItem(item.itemId),
        },
      ],
    );
  };
  return (
    <>
      <Stack.Screen options={{ title: t("timeBoxing.title") }} />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button
          icon={toolbarIcons.menu}
          accessibilityLabel={t("sidebar.menu")}
          onPress={open}
        />
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={toolbarIcons.add}
          accessibilityLabel={t("timeBoxing.addBlock")}
          onPress={() => router.push(`/forms/schedule-block?date=${date}`)}
        />
      </Stack.Toolbar>
      <ScrollView
        className="flex-1 bg-[--app-color-background]"
        contentContainerClassName="gap-6 px-5 pb-14 pt-4"
        contentInsetAdjustmentBehavior="automatic"
        scrollEnabled={!dialInteracting}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={theme.colors.primary} />}
      >
        <AppSegmentedControl
          values={[t("timeBoxing.viewDay"), t("timeBoxing.viewWeek"), t("timeBoxing.viewMonth")]}
          selectedIndex={VIEWS.indexOf(view)}
          onIndexChange={(index) => changeView(VIEWS[index])}
          style={{ width: "100%" }}
        />
        <View
          className="flex-row items-center justify-between rounded-2xl p-2"
          style={{ backgroundColor: alpha(theme.colors.foreground, 0.045) }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(view === "day" ? "timeBoxing.previousDay" : "timeBoxing.previous")}
            hitSlop={12}
            onPress={() => step(-1)}
          >
            <AppSymbol
              name="chevron.left"
              size={18}
              tintColor={theme.colors.foreground}
            />
          </Pressable>
          <Pressable onPress={() => showDate(flow.today)}>
            <Text
              className="font-bold"
              style={{ color: theme.colors.foreground }}
            >
              {rangeLabel}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(view === "day" ? "timeBoxing.nextDay" : "timeBoxing.next")}
            hitSlop={12}
            onPress={() => step(1)}
          >
            <AppSymbol
              name="chevron.right"
              size={18}
              tintColor={theme.colors.foreground}
            />
          </Pressable>
        </View>
        {view === "week" ? (
          <WeekView
            date={date}
            today={flow.today}
            nowMinutes={currentMinutes}
            // From the Sunday before, whose night blocks end on Monday.
            occurrences={occurrencesInRange(addDaysToDateKey(week.start, -1), week.days + 1)}
            onOpenDay={openDay}
            onEdit={edit}
          />
        ) : view === "month" ? (
          <MonthView
            date={date}
            today={flow.today}
            occurrences={occurrencesInRange(month.start, month.days)}
            onSelectDate={showDate}
            onOpenDay={openDay}
          />
        ) : (
          <>
            <View>
              <TimeMapDial
                key={date}
                boxes={timed}
                nowMinutes={nowMinutes}
                selectedId={selectedId}
                durationLabel={formatDuration(t, minutes)}
                mapLabel={t("timeBoxing.planned")}
                onUpdateBox={updateRange}
                onSelect={(id) => {
                  setSelectedId(id);
                  setLastMove(null);
                }}
                onInteractionChange={setDialInteracting}
              />
              {/* Fixed height, so selecting a block never shifts the list below. */}
              <View className="h-10 flex-row items-center justify-center gap-3">
                {lastMove ? (
                  <>
                    <Text accessibilityLiveRegion="polite" className="text-sm" style={{ color: theme.colors.muted }}>
                      {t("timeBoxing.movedTo", { startTime: lastMove.startTime, endTime: lastMove.endTime })}
                    </Text>
                    <DialAction label={t("timeBoxing.undo")} onPress={undoMove} />
                  </>
                ) : selected ? (
                  <DialAction label={t("common.edit")} onPress={() => edit(selected)} />
                ) : timed.length > 0 ? (
                  <Text className="text-xs" style={{ color: theme.colors.muted }}>
                    {t("timeBoxing.holdToMove")}
                  </Text>
                ) : null}
              </View>
            </View>
            <ScheduleTimeline
              occurrences={occurrences}
              continued={continued}
              nowMinutes={nowMinutes}
              offerFree={date >= flow.today}
              canComplete={(item) => item.date <= flow.today && !systemItemIds.has(item.itemId)}
              isRecurring={(item) => recurringItemIds.has(item.itemId)}
              selectedId={selectedId}
              onEdit={edit}
              onDelete={remove}
              onToggleHabit={toggleHabit}
              onAdd={(slot) =>
                router.push(
                  `/forms/schedule-block?date=${date}${slot ? `&startTime=${slot.startTime}&endTime=${slot.endTime}` : ""}`,
                )
              }
            />
            {cancelled.length > 0 ? (
              <View className="gap-2">
                <Text
                  className="text-sm font-bold uppercase"
                  style={{ color: theme.colors.muted }}
                >
                  {t("lifeFlowItems.cancelledOccurrences")}
                </Text>
                {cancelled.map((exception) => {
                  const item = flow.items.find(
                    (value) => value.id === exception.itemId,
                  );
                  if (!item) return null;
                  return (
                    <View
                      key={`${exception.itemId}|${exception.originalDate}`}
                      className="flex-row items-center gap-3 rounded-2xl p-3"
                      style={{
                        backgroundColor: alpha(theme.colors.foreground, 0.045),
                      }}
                    >
                      <View
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: item.color, opacity: 0.45 }}
                      />
                      <View className="min-w-0 flex-1">
                        <Text
                          numberOfLines={1}
                          className="font-semibold"
                          style={{ color: theme.colors.muted }}
                        >
                          {item.name}
                        </Text>
                        <Text className="text-xs" style={{ color: theme.colors.muted }}>
                          {t("lifeFlowItems.cancelledOccurrence")}
                        </Text>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t("lifeFlowItems.restoreOccurrence")}
                        onPress={() =>
                          void flow.restoreEventOccurrence(
                            exception.itemId,
                            exception.originalDate,
                          )
                        }
                        className="rounded-full px-3 py-2"
                        style={{ backgroundColor: alpha(theme.colors.primary, 0.12) }}
                      >
                        <Text className="text-xs font-bold" style={{ color: theme.colors.primary }}>
                          {t("lifeFlowItems.restore")}
                        </Text>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </>
  );
}

function DialAction({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={6}
      onPress={onPress}
      className="rounded-full px-4 py-2"
      style={{ backgroundColor: alpha(theme.colors.primary, 0.12) }}
    >
      <Text className="text-sm font-bold" style={{ color: theme.colors.primary }}>
        {label}
      </Text>
    </Pressable>
  );
}
