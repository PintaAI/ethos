import type { NowWidgetProps } from "./EthosNowWidget";
import type { ScheduleListWidgetProps } from "./EthosScheduleListWidget";

export type WidgetEntries<Props> = { date: Date; props: Props }[];

/** These widgets exist on iOS only. */
export function publishScheduleWidgets(_now: WidgetEntries<NowWidgetProps>, _list: WidgetEntries<ScheduleListWidgetProps>) {}
