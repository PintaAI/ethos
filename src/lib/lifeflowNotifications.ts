import type { SQLiteDatabase } from "expo-sqlite";

import { resolveItemOccurrences } from "@/data/lifeflow/itemRecurrence";
import { listItemExceptions, listItems, listUnifiedHabitLogs } from "@/data/lifeflow/unifiedRepository";
import { addDaysToDateKey, toDateKey } from "@/lib/date";
import { reconcileItemOccurrenceNotificationsAsync } from "@/lib/timeBoxNotifications";

const SCHEDULE_DAYS = 14;

/**
 * Makes the scheduled notifications match the stored schedule. Starts from
 * yesterday so a block running past midnight keeps its end notification.
 */
export async function reconcileLifeFlowNotificationsAsync(
  db: SQLiteDatabase,
  options: { requestPermission?: boolean; shouldCancel?: () => boolean } = {},
) {
  const yesterday = addDaysToDateKey(toDateKey(new Date()), -1);
  const [items, exceptions, logs] = await Promise.all([
    listItems(db), listItemExceptions(db), listUnifiedHabitLogs(db, yesterday),
  ]);
  if (options.shouldCancel?.()) return;
  await reconcileItemOccurrenceNotificationsAsync(
    resolveItemOccurrences(yesterday, SCHEDULE_DAYS + 1, items, exceptions, logs),
    options,
  );
}
