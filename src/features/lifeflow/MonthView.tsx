import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { AppSymbol } from "@/components/AppSymbol";
import { AppText as Text } from "@/components/AppText";
import { useAppTheme } from "@/components/provider/AppTheme";
import type { ItemOccurrence } from "@/data/lifeflow/types";
import { buildMonthCells, type MonthCell } from "@/features/lifeflow/monthGrid";
import { mix } from "@/lib/color";
import { formatDateKey, localeFromLanguage, parseDateKey } from "@/lib/date";

export function MonthView({
  date,
  today,
  occurrences,
  onSelectDate,
  onOpenDay,
}: {
  /** Selected date; its month is the month shown. */
  date: string;
  today: string;
  /** Everything in the grid range, sorted by date then time, without system items. */
  occurrences: ItemOccurrence[];
  onSelectDate: (date: string) => void;
  onOpenDay: (date: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const theme = useAppTheme();
  const locale = localeFromLanguage(i18n.language);
  // One shared formatter: creating one for each of up to 42 cells is slow on Hermes.
  const fullDate = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const cells = buildMonthCells(date, occurrences);
  const weeks = Array.from({ length: cells.length / 7 }, (_, index) => cells.slice(index * 7, index * 7 + 7));
  const agenda = occurrences.filter((item) => item.date === date);

  return (
    <View className="gap-4">
      <View>
        {/* Every day already announces its weekday. */}
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className="flex-row pb-1">
          {weeks[0].map((cell) => (
            <Text
              key={cell.date}
              numberOfLines={1}
              maxFontSizeMultiplier={1.2}
              className="flex-1 text-center text-xs font-semibold"
              style={{ color: theme.colors.muted }}
            >
              {formatDateKey(cell.date, { weekday: "short" }, locale)}
            </Text>
          ))}
        </View>
        {weeks.map((week) => (
          <View key={week[0].date} className="flex-row">
            {week.map((cell) => {
              const selected = cell.date === date;
              const isToday = cell.date === today;
              return (
                <DayCell
                  key={cell.date}
                  cell={cell}
                  selected={selected}
                  isToday={isToday}
                  label={[
                    fullDate.format(parseDateKey(cell.date)),
                    isToday && t("timeBoxing.today"),
                    t("timeBoxing.eventCount", { total: cell.eventCount }),
                  ].filter(Boolean).join(", ")}
                  hint={selected ? t("timeBoxing.openDay") : undefined}
                  onPress={() => (selected ? onOpenDay(cell.date) : onSelectDate(cell.date))}
                />
              );
            })}
          </View>
        ))}
      </View>

      <View className="gap-1.5">
        <Pressable
          accessibilityRole="button"
          accessibilityHint={t("timeBoxing.openDay")}
          onPress={() => onOpenDay(date)}
          className="min-h-11 flex-row items-center justify-between gap-3"
        >
          <Text className="min-w-0 flex-1 font-bold" style={{ color: theme.colors.foreground }}>
            {formatDateKey(date, { weekday: "long", day: "numeric", month: "long" }, locale)}
          </Text>
          <AppSymbol name="chevron.right" size={13} tintColor={theme.colors.muted} />
        </Pressable>
        {agenda.length === 0 ? (
          <Text style={{ color: theme.colors.muted }}>{t("timeBoxing.empty")}</Text>
        ) : (
          agenda.map((item) => <AgendaRow key={item.id} item={item} onPress={() => onOpenDay(date)} />)
        )}
      </View>
    </View>
  );
}

function DayCell({
  cell,
  selected,
  isToday,
  label,
  hint,
  onPress,
}: {
  cell: MonthCell;
  selected: boolean;
  isToday: boolean;
  label: string;
  hint?: string;
  onPress: () => void;
}) {
  const theme = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ selected }}
      onPress={onPress}
      className="min-w-0 flex-1 items-center gap-0.5 py-0.5"
      style={{ opacity: cell.inMonth ? 1 : 0.4 }}
    >
      {/* Today is a ring and the selected day a filled disc, so both stay visible on one day. */}
      <View
        className="h-[34px] w-[34px] items-center justify-center rounded-full"
        style={{ borderWidth: 1.5, borderColor: isToday ? theme.colors.primary : "transparent" }}
      >
        <View
          className="h-7 w-7 items-center justify-center rounded-full"
          style={{ backgroundColor: selected ? theme.colors.primary : "transparent" }}
        >
          <Text
            maxFontSizeMultiplier={1.2}
            className={selected || isToday ? "text-sm font-bold" : "text-sm"}
            style={{ color: selected ? theme.colors.inverseForeground : isToday ? theme.colors.primary : theme.colors.foreground }}
          >
            {cell.day}
          </Text>
        </View>
      </View>
      <View className="h-3 flex-row items-center justify-center gap-0.5">
        {cell.colors.map((color, index) => (
          <View key={index} className="h-[5px] w-[5px] rounded-full" style={{ backgroundColor: color }} />
        ))}
        {cell.extra > 0 ? (
          // Three dots leave about 19 pt in a cell on a 320 pt wide phone.
          <Text allowFontScaling={false} numberOfLines={1} style={{ color: theme.colors.muted, fontSize: 10 }}>
            +{cell.extra}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

function AgendaRow({ item, onPress }: { item: ItemOccurrence; onPress: () => void }) {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const time = item.startTime ? [item.startTime, item.endTime].filter(Boolean).join("–") : t("lifeFlowItems.allDay");
  const textColor = item.completed ? theme.colors.muted : theme.colors.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[item.name, time, item.completed && t("timeBoxing.completed")].filter(Boolean).join(", ")}
      accessibilityHint={t("timeBoxing.openDay")}
      onPress={onPress}
      className="min-h-11 flex-row items-center gap-3 rounded-2xl px-3 py-2"
      style={{ backgroundColor: mix(theme.colors.background, theme.colors.foreground, theme.isDark ? 0.045 : 0.035) }}
    >
      {/* Wide enough for the Indonesian "Sepanjang hari" to wrap between its words. */}
      <View className="w-16">
        {item.startTime ? (
          <>
            <Text className="text-sm font-bold" style={{ color: textColor }}>{item.startTime}</Text>
            {item.endTime ? <Text className="text-xs" style={{ color: theme.colors.muted }}>{item.endTime}</Text> : null}
          </>
        ) : (
          <Text className="text-xs" style={{ color: theme.colors.muted }}>{time}</Text>
        )}
      </View>
      <View className="w-1 self-stretch rounded-full" style={{ backgroundColor: item.color, opacity: item.completed ? 0.4 : 1 }} />
      <Text numberOfLines={2} className="min-w-0 flex-1 font-semibold" style={{ color: textColor }}>
        {item.name}
      </Text>
    </Pressable>
  );
}
