import { useEffect } from "react";
import { useTranslation } from "react-i18next";

import type { TimedItemOccurrence } from "@/components/lifeflow/TimeMapDial";
import { useAppTheme } from "@/components/provider/AppTheme";
import { useLifeFlow } from "@/data/lifeflow/LifeFlowProvider";
import { addDaysToDateKey, formatDateKey, localeFromLanguage } from "@/lib/date";
import { getTimeBoxFocusDuration } from "@/lib/timeBox";
import type { NowWidgetProps } from "@/widgets/EthosNowWidget";
import type { ScheduleListRow } from "@/widgets/EthosScheduleListWidget";
import { publishScheduleWidgets } from "@/widgets/publishScheduleWidgets";
import { publishTimeMapWidget } from "@/widgets/publishTimeMapWidget";
import { buildListTimeline, buildNowTimeline, type NowEntry } from "@/widgets/scheduleTimelines";

// The widgets keep following the schedule this long without the app being opened.
const NOW_DAYS = 7;
// These carry whole days, and iOS gives widgets little memory.
const FULL_DAYS = 3;

export function ScheduleWidgetsSync() {
  const { t, i18n } = useTranslation();
  const { colors, isDark } = useAppTheme();
  const { loading, today, items, exceptions, habitLogs, getOccurrencesForRange } = useLifeFlow();
  const { background, foreground, muted } = colors;

  useEffect(() => {
    if (loading) return;
    const theme = { backgroundColor: background, foregroundColor: foreground, mutedColor: muted };
    const until = (endTime: string) => t("timeBoxing.untilTime", { endTime }).toLowerCase();
    const describe = ({ status, range }: NowEntry): Omit<NowWidgetProps, keyof typeof theme> => {
      if (status.type === "free" || status.type === "done") {
        const title = t(status.type === "done" ? "timeBoxing.dayDone" : "timeBoxing.free");
        return { status: t("timeBoxing.now"), title, inline: title };
      }
      const { name, color, startTime } = status.item;
      if (status.type === "next" || !range) {
        return { status: t("timeBoxing.next"), title: name, color, detail: startTime!, inline: `${startTime} ${name}` };
      }
      const label = t(status.type === "break" ? "timeBoxing.onBreak" : "timeBoxing.now");
      const detail = until(range.endTime);
      return {
        status: label,
        title: name,
        color,
        detail,
        inline: `${status.type === "break" ? label : name} · ${detail}`,
        startsAt: range.start.getTime(),
        endsAt: range.end.getTime(),
      };
    };
    const compact = (hours: number, minutes: number) =>
      hours > 0 && minutes > 0
        ? t("timeBoxing.compactHoursMinutes", { hours, minutes })
        : hours > 0 ? t("timeBoxing.compactHours", { hours }) : t("timeBoxing.compactMinutes", { minutes });
    try {
      const now = new Date();
      const occurrences = getOccurrencesForRange(addDaysToDateKey(today, -1), NOW_DAYS + 1);
      const locale = localeFromLanguage(i18n.language);
      const states = buildNowTimeline(occurrences, now, today, NOW_DAYS).map((entry) => ({ date: entry.date, ...describe(entry) }));
      const fullDays = Array.from({ length: FULL_DAYS }, (_, index) => addDaysToDateKey(today, index));
      publishScheduleWidgets(
        states.map(({ date, ...props }) => ({ date, props: { ...props, ...theme } })),
        buildListTimeline(occurrences, now, today, FULL_DAYS).map(({ date, day, blocks }) => ({
          date,
          props: {
            day: formatDateKey(day, { weekday: "long", day: "numeric", month: "short" }, locale),
            emptyLabel: t("timeBoxing.empty"),
            rows: blocks.map(({ item, status }): ScheduleListRow => ({
              time: item.startTime!,
              title: item.name,
              color: item.color,
              past: status === "past",
              ...(status === "now" ? { until: until(item.endTime!) } : {}),
            })),
            ...theme,
          },
        })),
      );
      publishTimeMapWidget({
        ...theme,
        isDark,
        mapLabel: t("timeBoxing.planned"),
        days: fullDays.map((date) => {
          const boxes = occurrences.filter(
            (item): item is TimedItemOccurrence => item.date === date && item.startTime !== null && item.endTime !== null,
          );
          const minutes = boxes.reduce((sum, box) => sum + getTimeBoxFocusDuration(box.startTime, box.endTime, box.breakDurations), 0);
          return { date, boxes, durationLabel: compact(Math.floor(minutes / 60), minutes % 60) };
        }),
        states: states
          .filter(({ date }) => date < new Date(`${addDaysToDateKey(today, FULL_DAYS)}T00:00:00`))
          .map(({ date, status, title, detail, color }) => ({
            timestamp: date.getTime(), status, title, ...(detail ? { detail } : {}), ...(color ? { color } : {}),
          })),
        formatAvailable: (hours, minutes) => ({
          full: minutes === 0
            ? t("timeBoxing.availableDurationHours", { hours })
            : t("timeBoxing.availableDuration", { hours, minutes }),
          compact: compact(hours, minutes),
        }),
      });
    } catch (error) {
      console.warn("Failed to update the schedule widgets", error);
    }
    // getOccurrencesForRange is new on every render; the items, exceptions and logs are what it reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [background, exceptions, foreground, habitLogs, i18n.language, isDark, items, loading, muted, t, today]);

  return null;
}
