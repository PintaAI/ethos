import { useEffect } from "react";
import { useTranslation } from "react-i18next";

import { useAppTheme } from "@/components/provider/AppTheme";
import { useLifeFlow } from "@/data/lifeflow/LifeFlowProvider";
import { addDaysToDateKey, formatDateKey, localeFromLanguage } from "@/lib/date";
import type { NowWidgetProps } from "@/widgets/EthosNowWidget";
import type { ScheduleListRow } from "@/widgets/EthosScheduleListWidget";
import { publishScheduleWidgets } from "@/widgets/publishScheduleWidgets";
import { buildListTimeline, buildNowTimeline, type NowEntry } from "@/widgets/scheduleTimelines";

// The widgets keep following the schedule this long without the app being opened.
const NOW_DAYS = 7;
// Every entry carries a whole day, and iOS gives widgets little memory.
const LIST_DAYS = 3;

export function ScheduleWidgetsSync() {
  const { t, i18n } = useTranslation();
  const { colors } = useAppTheme();
  const { loading, today, items, exceptions, getOccurrencesForRange } = useLifeFlow();
  const { background, foreground, muted } = colors;

  useEffect(() => {
    if (loading) return;
    const until = (endTime: string) => t("timeBoxing.untilTime", { endTime }).toLowerCase();
    const nowProps = ({ status, range }: NowEntry): NowWidgetProps => {
      if (status.type === "free" || status.type === "done") {
        const title = t(status.type === "done" ? "timeBoxing.dayDone" : "timeBoxing.free");
        return { label: t("timeBoxing.now"), title, inline: title };
      }
      const { name, startTime } = status.item;
      if (status.type === "next" || !range) {
        return { label: `${t("timeBoxing.next")} · ${startTime}`, title: name, inline: `${startTime} ${name}` };
      }
      const label = t(status.type === "break" ? "timeBoxing.onBreak" : "timeBoxing.now");
      return {
        label: `${label} · ${until(range.endTime)}`,
        title: name,
        inline: `${status.type === "break" ? label : name} · ${until(range.endTime)}`,
        startsAt: range.start.getTime(),
        endsAt: range.end.getTime(),
      };
    };
    try {
      const now = new Date();
      const occurrences = getOccurrencesForRange(addDaysToDateKey(today, -1), NOW_DAYS + 1);
      const locale = localeFromLanguage(i18n.language);
      publishScheduleWidgets(
        buildNowTimeline(occurrences, now, today, NOW_DAYS).map((entry) => ({ date: entry.date, props: nowProps(entry) })),
        buildListTimeline(occurrences, now, today, LIST_DAYS).map(({ date, day, blocks }) => ({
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
            backgroundColor: background,
            foregroundColor: foreground,
            mutedColor: muted,
          },
        })),
      );
    } catch (error) {
      console.warn("Failed to update the schedule widgets", error);
    }
    // getOccurrencesForRange is new on every render; items and exceptions are what it reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [background, exceptions, foreground, i18n.language, items, loading, muted, t, today]);

  return null;
}
