import EthosNowWidget, { type NowWidgetProps } from "./EthosNowWidget";
import EthosScheduleListWidget, { type ScheduleListWidgetProps } from "./EthosScheduleListWidget";
import type { WidgetEntries } from "./publishScheduleWidgets";

export function publishScheduleWidgets(now: WidgetEntries<NowWidgetProps>, list: WidgetEntries<ScheduleListWidgetProps>) {
  EthosNowWidget.updateTimeline(now);
  EthosScheduleListWidget.updateTimeline(list);
}
