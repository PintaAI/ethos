// @ts-nocheck -- Executed directly by Bun's test runner.
import { expect, mock, setSystemTime, test } from "bun:test";
import { createSyncDatabase } from "../../tests/helpers/syncDatabase";

let scheduled = [];
let prompts = 0;
let nextId = 0;
mock.module("react-native", () => ({ Platform: { OS: "ios" } }));
mock.module("@/i18n", () => ({ default: { t: (key) => key } }));
mock.module("@/lib/notifications", () => ({
  DEFAULT_NOTIFICATION_CHANNEL_ID: "default",
  notificationsAreAllowedAsync: async () => true,
  prepareDefaultNotificationChannelAsync: async () => undefined,
  requestNotificationPermissionsAsync: async () => { prompts += 1; return true; },
}));
mock.module("expo-notifications", () => ({
  SchedulableTriggerInputTypes: { DATE: "date" },
  getAllScheduledNotificationsAsync: async () => [...scheduled],
  cancelScheduledNotificationAsync: async (id) => { scheduled = scheduled.filter((value) => value.identifier !== id); },
  scheduleNotificationAsync: async (request) => { scheduled.push({ identifier: String(nextId += 1), ...request }); },
}));
const { reconcileLifeFlowNotificationsAsync } = await import("./lifeflowNotifications");
const { createItem, setUnifiedHabitCompleted } = await import("@/data/lifeflow/unifiedRepository");

const base = { color: "#5B8CFF", startsOn: "2026-12-30", breakDurations: [], recurrence: null };
const events = () => scheduled.map((value) => [value.content.data.event, new Date(value.content.data.scheduledAt).toISOString()]).sort();
const local = (value) => new Date(value).toISOString();

test("the end notification of an overnight block survives midnight", async () => {
  const { db, sqlite } = await createSyncDatabase();
  scheduled = [];
  try {
    setSystemTime(new Date("2026-12-30T21:00:00"));
    await createItem(db, { ...base, kind: "event", name: "Sleep", startTime: "23:00", endTime: "06:00" });
    await reconcileLifeFlowNotificationsAsync(db, { requestPermission: false });
    expect(events()).toEqual([["end", local("2026-12-31T06:00:00")], ["start", local("2026-12-30T23:00:00")]]);
    setSystemTime(new Date("2026-12-31T00:30:00"));
    scheduled = scheduled.filter((value) => value.content.data.event === "end");
    await reconcileLifeFlowNotificationsAsync(db, { requestPermission: false });
    expect(events()).toEqual([["end", local("2026-12-31T06:00:00")]]);
    expect(prompts).toBe(0);
  } finally { setSystemTime(); sqlite.close(); }
});

test("completing a habit cancels its remaining notifications for that day only", async () => {
  const { db, sqlite } = await createSyncDatabase();
  scheduled = [];
  try {
    setSystemTime(new Date("2026-12-30T08:00:00"));
    const habit = await createItem(db, { ...base, kind: "habit", name: "Read", startTime: "20:00", endTime: "20:30",
      notifyStart: true, notifyEnd: false, recurrence: { frequency: "daily", interval: 1, weekdays: [], endsOn: "2026-12-31" } });
    await reconcileLifeFlowNotificationsAsync(db, { requestPermission: false });
    expect(events()).toEqual([["start", local("2026-12-30T20:00:00")], ["start", local("2026-12-31T20:00:00")]]);
    await setUnifiedHabitCompleted(db, habit.id, "2026-12-30", true);
    await reconcileLifeFlowNotificationsAsync(db, { requestPermission: false });
    expect(events()).toEqual([["start", local("2026-12-31T20:00:00")]]);
  } finally { setSystemTime(); sqlite.close(); }
});
