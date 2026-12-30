import { useState } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { useTranslation } from "react-i18next";
import { AppText as Text } from "@/components/AppText";
import { useAppTheme } from "@/components/provider/AppTheme";
import type { ItemOccurrence } from "@/data/lifeflow/types";
import { buildWeekGrid, placeSegments, weekRange, type PlacedSegment } from "@/features/lifeflow/weekGrid";
import { alpha, mix } from "@/lib/color";
import { formatDateKey, localeFromLanguage } from "@/lib/date";
import { minutesToTime } from "@/lib/timeBox";

const SCREEN_PADDING = 20;
const HOUR_COLUMN_WIDTH = 22;
const DETAIL_HEIGHT = 48;
const DETAIL_GAP = 4;
const MIN_HOUR_HEIGHT = 28;
const MAX_HOUR_HEIGHT = 36;
const COMFORTABLE_GRID_HEIGHT = 576;
// Includes the 1 pt background-colored edge that separates touching blocks.
const MIN_BLOCK_HEIGHT = 14;
const NAME_LINE_HEIGHT = 11;
const NAME_MIN_WIDTH = 26;
// Half a label, so the first and last hour are not cut off.
const LABEL_OVERHANG = 7;

export function WeekView({
  date,
  today,
  nowMinutes,
  occurrences,
  onOpenDay,
  onEdit,
}: {
  /** The Monday-to-Sunday week containing this date is shown. */
  date: string;
  today: string;
  nowMinutes: number | null;
  /** From the day before the Monday through Sunday, sorted by date then time. */
  occurrences: ItemOccurrence[];
  onOpenDay: (date: string) => void;
  onEdit: (item: ItemOccurrence) => void;
}) {
  const { t, i18n } = useTranslation();
  const theme = useAppTheme();
  const { width } = useWindowDimensions();
  const [selection, setSelection] = useState<{ week: string; id: string; continued: boolean } | null>(null);
  const locale = localeFromLanguage(i18n.language);
  const week = weekRange(date).start;
  const { days, fromHour, toHour } = buildWeekGrid(week, occurrences);
  // The week is part of the selection because a Sunday night block is visible in two weeks.
  const selectedSegments = selection?.week === week
    ? days.flatMap((day) => day.segments).filter((segment) => segment.item.id === selection.id)
    : [];
  const tapped = selectedSegments.find((segment) => segment.continued === selection?.continued) ?? selectedSegments[0];
  const selected = tapped?.item ?? null;

  const hours = Array.from({ length: toHour - fromHour + 1 }, (_, index) => fromHour + index);
  const hourHeight = Math.max(MIN_HOUR_HEIGHT, Math.min(MAX_HOUR_HEIGHT, COMFORTABLE_GRID_HEIGHT / (toHour - fromHour)));
  const gridHeight = (toHour - fromHour) * hourHeight;
  const columnWidth = (width - SCREEN_PADDING * 2 - HOUR_COLUMN_WIDTH) / days.length;
  const nowTop = nowMinutes === null ? null : (nowMinutes / 60 - fromHour) * hourHeight;
  // Next to the tapped block: the top of the week may be scrolled out of view.
  const tappedTop = tapped ? (tapped.startMinutes / 60 - fromHour) * hourHeight : 0;
  const tappedBottom = tapped ? (tapped.endMinutes / 60 - fromHour) * hourHeight : 0;
  const detailTop = tappedTop >= DETAIL_HEIGHT + DETAIL_GAP
    ? tappedTop - DETAIL_HEIGHT - DETAIL_GAP
    : Math.min(tappedBottom + DETAIL_GAP, gridHeight - DETAIL_HEIGHT);
  const hasUntimed = days.some((day) => day.untimedEvents.length > 0);

  return (
    <View>
      <View className="flex-row" style={{ paddingLeft: HOUR_COLUMN_WIDTH }}>
        {days.map((day) => {
          const isToday = day.date === today;
          return (
            <Pressable
              key={day.date}
              accessibilityRole="button"
              accessibilityLabel={[isToday && t("timeBoxing.today"), fullDate(day.date, locale)].filter(Boolean).join(", ")}
              accessibilityHint={t("timeBoxing.openDay")}
              onPress={() => onOpenDay(day.date)}
              className="flex-1 items-center gap-0.5 py-1"
            >
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={1.2}
                style={{ color: isToday ? theme.colors.primary : theme.colors.muted, fontSize: 11, fontWeight: isToday ? "700" : "400" }}
              >
                {formatDateKey(day.date, { weekday: "short" }, locale)}
              </Text>
              <View
                className="h-7 w-7 items-center justify-center rounded-full"
                style={{ backgroundColor: isToday ? theme.colors.primary : "transparent" }}
              >
                <Text
                  maxFontSizeMultiplier={1.2}
                  style={{ color: isToday ? textColorOn(theme.colors.primary) : theme.colors.foreground, fontSize: 15, fontWeight: "600" }}
                >
                  {Number(day.date.slice(-2))}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      {hasUntimed ? (
        <View className="flex-row" style={{ height: 16, paddingLeft: HOUR_COLUMN_WIDTH }}>
          {days.map(({ date: day, untimedEvents }) => (
            <View
              key={day}
              accessible={untimedEvents.length > 0}
              accessibilityLabel={untimedEvents.length > 0
                ? `${fullDate(day, locale)}, ${t("timeBoxing.eventCount", { total: untimedEvents.length })}`
                : undefined}
              className="flex-1 flex-row items-center justify-center gap-0.5"
            >
              {untimedEvents.slice(0, 2).map((item) => (
                <View key={item.id} className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: item.color }} />
              ))}
              {untimedEvents.length > 2 ? (
                <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ color: theme.colors.muted, fontSize: 9 }}>
                  +{untimedEvents.length - 2}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}

      <View style={{ paddingVertical: LABEL_OVERHANG }}>
        <View style={{ height: gridHeight }}>
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            className="absolute inset-0"
          >
            {hours.map((hour) => (
              <View
                key={hour}
                className="absolute left-0 right-0 flex-row items-center"
                style={{ height: LABEL_OVERHANG * 2, top: (hour - fromHour) * hourHeight - LABEL_OVERHANG }}
              >
                <Text maxFontSizeMultiplier={1.1} style={{ width: HOUR_COLUMN_WIDTH, color: theme.colors.muted, fontSize: 10 }}>
                  {String(hour).padStart(2, "0")}
                </Text>
                <View className="flex-1" style={{ height: 1, backgroundColor: alpha(theme.colors.foreground, 0.07) }} />
              </View>
            ))}
          </View>

          <Pressable
            accessible={false}
            disabled={!selected}
            onPress={() => setSelection(null)}
            className="absolute inset-0"
          />

          <View pointerEvents="box-none" className="flex-1 flex-row" style={{ paddingLeft: HOUR_COLUMN_WIDTH }}>
            {days.map((day) => {
              const isToday = day.date === today;
              return (
                <View
                  key={day.date}
                  pointerEvents="box-none"
                  className="flex-1"
                  style={{ backgroundColor: isToday ? alpha(theme.colors.primary, 0.07) : "transparent" }}
                >
                  {placeSegments(day.segments, { fromHour, toHour, hourHeight, minHeight: MIN_BLOCK_HEIGHT }).map((segment) => {
                    const { id } = segment.item;
                    const isSelected = id === selected?.id;
                    return (
                      <WeekBlock
                        key={`${id}|${segment.continued}`}
                        segment={segment}
                        width={columnWidth / segment.laneCount}
                        selected={isSelected}
                        locale={locale}
                        onPress={() => setSelection(isSelected ? null : { week, id, continued: segment.continued })}
                      />
                    );
                  })}
                  {isToday && nowMinutes !== null && nowTop !== null && nowTop >= 0 && nowTop <= gridHeight ? (
                    <View
                      pointerEvents="none"
                      accessible
                      accessibilityLabel={`${t("timeBoxing.now")} ${minutesToTime(nowMinutes)}`}
                      className="absolute left-0 right-0 flex-row items-center"
                      style={{ height: 6, top: nowTop - 3 }}
                    >
                      <View className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: theme.colors.primary }} />
                      <View className="h-0.5 flex-1" style={{ backgroundColor: theme.colors.primary }} />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
          {selected ? (
            <View accessibilityLiveRegion="polite" className="absolute left-0 right-0" style={{ height: DETAIL_HEIGHT, top: detailTop }}>
              <SelectedBlock item={selected} locale={locale} onEdit={() => onEdit(selected)} />
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function WeekBlock({
  segment,
  width,
  selected,
  locale,
  onPress,
}: {
  segment: PlacedSegment;
  width: number;
  selected: boolean;
  locale: string;
  onPress: () => void;
}) {
  const theme = useAppTheme();
  const { item, lane, laneCount, top, height, hitTop, hitBottom } = segment;
  // Mixing instead of opacity keeps the name readable and hides the hour lines.
  // mix() takes the second color's green from its blue channel, so the near-neutral background goes there.
  const color = item.completed ? mix(item.color, theme.colors.background, 0.65) : item.color;
  const borderWidth = selected ? 2 : 1;
  const nameLines = width < NAME_MIN_WIDTH ? 0 : Math.floor((height - 3) / NAME_LINE_HEIGHT);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.name}, ${fullDate(item.date, locale)}, ${item.startTime}–${item.endTime}`}
      accessibilityState={{ selected }}
      hitSlop={{ top: hitTop, bottom: hitBottom }}
      onPress={onPress}
      style={{
        position: "absolute",
        top,
        height,
        left: `${(lane / laneCount) * 100}%`,
        width: `${100 / laneCount}%`,
        overflow: "hidden",
        borderRadius: 5,
        borderWidth,
        borderColor: selected ? theme.colors.foreground : theme.colors.background,
        backgroundColor: color,
        paddingHorizontal: 3 - borderWidth,
        paddingTop: 2 - borderWidth,
      }}
    >
      {nameLines > 0 ? (
        <Text
          numberOfLines={nameLines}
          // Android only supports "tail" on more than one line.
          ellipsizeMode={nameLines === 1 ? "clip" : "tail"}
          allowFontScaling={false}
          style={{ color: textColorOn(color), fontSize: 9, fontWeight: "600", lineHeight: NAME_LINE_HEIGHT }}
        >
          {item.name}
        </Text>
      ) : null}
    </Pressable>
  );
}

function SelectedBlock({ item, locale, onEdit }: { item: ItemOccurrence; locale: string; onEdit: () => void }) {
  const { t } = useTranslation();
  const theme = useAppTheme();
  return (
    <View
      className="flex-1 flex-row items-center gap-3 rounded-2xl pl-3"
      style={{
        backgroundColor: mix(theme.colors.background, theme.colors.foreground, theme.isDark ? 0.12 : 0.035),
        borderColor: alpha(theme.colors.foreground, 0.15),
        borderWidth: 1,
      }}
    >
      <View className="my-2 w-1 self-stretch rounded-full" style={{ backgroundColor: item.color }} />
      <View className="min-w-0 flex-1">
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={1.25}
          style={{ color: theme.colors.foreground, fontSize: 15, fontWeight: "600" }}
        >
          {item.name}
        </Text>
        <Text numberOfLines={1} maxFontSizeMultiplier={1.25} style={{ color: theme.colors.muted, fontSize: 12 }}>
          {formatDateKey(item.date, { weekday: "short", day: "numeric", month: "short" }, locale)} · {item.startTime}–{item.endTime}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t("common.edit")}, ${item.name}`}
        onPress={onEdit}
        className="justify-center self-stretch px-4"
      >
        <Text maxFontSizeMultiplier={1.25} style={{ color: theme.colors.primary, fontSize: 14, fontWeight: "700" }}>
          {t("common.edit")}
        </Text>
      </Pressable>
    </View>
  );
}

function fullDate(date: string, locale: string) {
  return formatDateKey(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" }, locale);
}

function textColorOn(background: string) {
  const value = background.replace("#", "");
  if (value.length !== 6) return "#FFFFFF";
  const [red, green, blue] = [0, 2, 4].map((offset) => Number.parseInt(value.slice(offset, offset + 2), 16));
  return (red * 299 + green * 587 + blue * 114) / 1000 > 160 ? "#111827" : "#FFFFFF";
}
