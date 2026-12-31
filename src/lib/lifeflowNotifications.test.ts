// @ts-nocheck -- Executed directly by Bun's test runner.
import { expect, mock, setSystemTime, test } from "bun:test";
import { createSyncDatabase } from "../../tests/helpers/syncDatabase";

let scheduled = [];
let prompts = 0;
let nextId = 0;
const platform = { OS: "ios" };
mock.module("react-native", () => ({ Platform: platform }));
mock.module("@/i18n", () => ({ default: { t: (key, values = {}) => [key.split(".").at(-1), ...Object.values(values)].join(" ") } }));
const files = new Map();
mock.module("expo-file-system", () => ({
  Paths: { cache: "file:///cache" },
  Directory: class { constructor(...parts) { this.uri = parts.join("/"); } create() {} },
  File: class { constructor(directory, name) { this.uri = `${directory.uri}/${name}`; } write(bytes) { files.set(this.uri, bytes); } },
}));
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
  scheduleNotificationAsync: async (request) => {
    scheduled = scheduled.filter((value) => value.identifier !== request.identifier);
    scheduled.push({ identifier: String(nextId += 1), ...request });
  },
}));
const { reconcileLifeFlowNotificationsAsync } = await import("./lifeflowNotifications");
const { ringBlockTimerAsync, startBlockTimerAlertAsync, stopBlockTimerAlertAsync } = await import("./timeBoxNotifications");
const { createItem, setUnifiedHabitCompleted, updateItem } = await import("@/data/lifeflow/unifiedRepository");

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

test("texts stay short, name what comes next and never double up", async () => {
  const { db, sqlite } = await createSyncDatabase();
  scheduled = [];
  files.clear();
  try {
    setSystemTime(new Date("2026-12-30T08:00:00"));
    await createItem(db, { ...base, kind: "event", name: "Work", startTime: "09:00", endTime: "10:10", breakDurations: [10] });
    await createItem(db, { ...base, kind: "event", name: "Call", color: "#FF9F43", startTime: "10:10", endTime: "11:00" });
    await createItem(db, { ...base, kind: "event", name: "Gym", color: "#2ECF8F", startTime: "12:00", endTime: "13:00" });
    await reconcileLifeFlowNotificationsAsync(db, { requestPermission: false });
    expect(scheduled.map(({ content }) => `${content.title} | ${content.body}`)).toEqual([
      "Work | 09:00–10:10",
      "breakNotification 10 | Work",
      "resumeNotification Work | untilTime 10:10",
      "Call | 10:10–11:00",
      "Call ✓ | nextBlockNotification Gym 12:00",
      "Gym | 12:00–13:00",
      "Gym ✓ | 12:00–13:00",
    ]);
  } finally { setSystemTime(); sqlite.close(); }
});

test("each notification carries its own image and follows a new color", async () => {
  const { db, sqlite } = await createSyncDatabase();
  scheduled = [];
  files.clear();
  try {
    setSystemTime(new Date("2026-12-30T08:00:00"));
    const item = await createItem(db, { ...base, kind: "event", name: "Work", startTime: "09:00", endTime: "10:00" });
    const reconcile = () => reconcileLifeFlowNotificationsAsync(db, { requestPermission: false });
    await reconcile();
    const urls = scheduled.map(({ content }) => content.attachments[0].url);
    expect(new Set(urls).size).toBe(2);
    expect([...files.keys()]).toEqual(urls);
    expect([...files.get(urls[0]).slice(41, 44)]).toEqual([0x5b, 0x8c, 0xff]);
    const ids = scheduled.map((value) => value.identifier);
    await reconcile();
    expect(scheduled.map((value) => value.identifier)).toEqual(ids);
    await updateItem(db, item.id, { color: "#2ECF8F" });
    await reconcile();
    expect(scheduled.map(({ content }) => content.data.color)).toEqual(["#2ECF8F", "#2ECF8F"]);
    expect(scheduled.some((value) => ids.includes(value.identifier))).toBe(false);
  } finally { setSystemTime(); sqlite.close(); }
});

test("an open timer sounds once at the end of its block", async () => {
  const { db, sqlite } = await createSyncDatabase();
  scheduled = [];
  const timer = () => scheduled.filter((value) => value.identifier === "block-timer");
  const block = (item) => ({ ...item, id: `${item.id}|2026-12-30`, date: "2026-12-30" });
  try {
    setSystemTime(new Date("2026-12-30T09:10:00"));
    const silent = await createItem(db, { ...base, kind: "event", name: "Work", startTime: "09:00", endTime: "11:00", notifyEnd: false });
    await reconcileLifeFlowNotificationsAsync(db, { requestPermission: false });
    await startBlockTimerAlertAsync(block(silent));
    expect(timer().map((value) => [value.content.title, value.content.sound, value.trigger.date.toISOString()])).toEqual([["Work ✓", "timer_done.wav", local("2026-12-30T11:00:00")]]);

    // It survives a sync, and steps aside once the block announces its own end.
    await reconcileLifeFlowNotificationsAsync(db, { requestPermission: false });
    expect(timer()).toHaveLength(1);
    await updateItem(db, silent.id, { notifyEnd: true });
    await reconcileLifeFlowNotificationsAsync(db, { requestPermission: false });
    expect(timer()).toHaveLength(0);
    expect(events()).toEqual([["end", local("2026-12-30T11:00:00")]]);
    expect(scheduled[0].content.sound).toBe("timer_done.wav");
    await stopBlockTimerAlertAsync();
    expect(scheduled.map((value) => [value.content.sound, value.trigger.date.toISOString()])).toEqual([["default", local("2026-12-30T11:00:00")]]);
    await startBlockTimerAlertAsync(block(silent));

    await updateItem(db, silent.id, { notifyEnd: false });
    await reconcileLifeFlowNotificationsAsync(db, { requestPermission: false });
    expect(timer()).toHaveLength(1);
    await stopBlockTimerAlertAsync();
    await reconcileLifeFlowNotificationsAsync(db, { requestPermission: false });
    expect(scheduled).toHaveLength(0);
  } finally { await stopBlockTimerAlertAsync(); setSystemTime(); sqlite.close(); }
});

test("Android rings right away when its scheduled notification is late", async () => {
  scheduled = [];
  try {
    platform.OS = "android";
    setSystemTime(new Date("2026-12-30T10:00:00"));
    await startBlockTimerAlertAsync({ id: "a", name: "Work", color: "#5B8CFF", date: "2026-12-30", startTime: "09:00", endTime: "11:00", breakDurations: [] });
    setSystemTime(new Date("2026-12-30T11:00:00"));
    await ringBlockTimerAsync();
    expect(scheduled.map((value) => [value.content.title, value.trigger])).toEqual([["Work ✓", { channelId: "default" }]]);
    // Already delivered: nothing left to bring forward.
    scheduled = [];
    await ringBlockTimerAsync();
    expect(scheduled).toEqual([]);
  } finally { await stopBlockTimerAlertAsync(); platform.OS = "ios"; setSystemTime(); }
});
