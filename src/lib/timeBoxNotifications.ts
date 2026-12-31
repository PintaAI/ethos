import { Directory, File, Paths } from "expo-file-system";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import i18n from "@/i18n";
import type { ItemOccurrence } from "@/data/lifeflow/types";
import type { TimedBlock } from "@/features/lifeflow/blockTimer";
import { blockBadgePng } from "@/lib/blockBadge";
import { parseDateKey, toDateKey } from "@/lib/date";
import {
  DEFAULT_NOTIFICATION_CHANNEL_ID,
  notificationsAreAllowedAsync,
  prepareDefaultNotificationChannelAsync,
  requestNotificationPermissionsAsync,
} from "@/lib/notifications";
import { getTimeBoxBreakRanges, getTimeBoxDates, timeToMinutes } from "@/lib/timeBox";

const TIME_BOX_NOTIFICATION_KIND = "item-occurrence-reminder";
const TIMER_NOTIFICATION_ID = "block-timer";
// Android ties sounds to channels, so there the timer keeps the default sound.
const TIMER_SOUND = Platform.OS === "ios" ? "timer_done.wav" : "default";
const MAX_SCHEDULED_EVENTS = 40;
let reconcileQueue: Promise<void> = Promise.resolve();
let timerBlock: TimedBlock | null = null;

type ReconcileNotificationOptions = {
  requestPermission?: boolean;
  shouldCancel?: () => boolean;
};

type TimeBoxNotificationEvent = {
  box: TimedNotificationOccurrence;
  event: "start" | "end" | `break-start-${number}` | `break-resume-${number}`;
  date: Date;
  title: string;
  body: string;
};

type TimedNotificationOccurrence = {
  id: string;
  date: string;
  title: string;
  startTime: string;
  endTime: string;
  breakDurations: number[];
  color: string | null;
  completed: boolean;
  notifyStart: boolean;
  notifyEnd: boolean;
};

export function reconcileItemOccurrenceNotificationsAsync(
  occurrences: ItemOccurrence[],
  options: ReconcileNotificationOptions = {},
) {
  const snapshot = occurrences.filter(
    (occurrence): occurrence is ItemOccurrence & { startTime: string; endTime: string } => occurrence.startTime !== null && occurrence.endTime !== null,
  ).map((occurrence) => ({
    id: occurrence.id,
    date: occurrence.date,
    title: occurrence.name,
    startTime: occurrence.startTime,
    endTime: occurrence.endTime,
    breakDurations: [...occurrence.breakDurations],
    color: occurrence.color,
    completed: occurrence.kind === "habit" && occurrence.completed,
    notifyStart: occurrence.notifyStart !== false,
    notifyEnd: occurrence.notifyEnd !== false,
  }));
  return enqueue(async () => {
    await reconcileTimeBoxNotificationsNowAsync(snapshot, options);
    if (timerBlock && !options.shouldCancel?.()) await scheduleTimerEndAsync();
  });
}

/** Makes sure the end of this block sounds, also when its own end notification is off or the phone is locked. */
export function startBlockTimerAlertAsync(block: TimedBlock) {
  return enqueue(async () => {
    timerBlock = block;
    await scheduleTimerEndAsync();
  });
}

export function stopBlockTimerAlertAsync() {
  return enqueue(async () => {
    timerBlock = null;
    if (Platform.OS !== "ios" && Platform.OS !== "android") return;
    for (const notification of await Notifications.getAllScheduledNotificationsAsync()) {
      if (notification.identifier === TIMER_NOTIFICATION_ID) {
        await Notifications.cancelScheduledNotificationAsync(TIMER_NOTIFICATION_ID);
      } else if (notification.content.data?.timer === true) await setTimerSoundAsync(notification, false);
    }
  });
}

/** Android may hold a scheduled notification back for minutes; an open timer knows better. */
export function ringBlockTimerAsync() {
  return enqueue(async () => {
    if (Platform.OS !== "android" || !timerBlock) return;
    const late = await findScheduledAtAsync(endOf(timerBlock).getTime());
    if (!late) return;
    const { title, body, data } = late.content;
    await Notifications.cancelScheduledNotificationAsync(late.identifier);
    await Notifications.scheduleNotificationAsync({
      content: notificationContent(title, body, { ...data }),
      trigger: { channelId: DEFAULT_NOTIFICATION_CHANNEL_ID },
    });
  });
}

async function scheduleTimerEndAsync() {
  if (!timerBlock || (Platform.OS !== "ios" && Platform.OS !== "android")) return;
  const block = timerBlock;
  const date = endOf(block);
  await Notifications.cancelScheduledNotificationAsync(TIMER_NOTIFICATION_ID);
  if (date.getTime() <= Date.now() || !await notificationsAreAllowedAsync()) return;
  // The block's own end, or a block that starts right away, already sounds at that moment.
  const announced = await findScheduledAtAsync(date.getTime());
  if (announced) {
    if (announced.content.data?.timer !== true) await setTimerSoundAsync(announced, true);
    return;
  }
  await prepareDefaultNotificationChannelAsync();
  await Notifications.scheduleNotificationAsync({
    identifier: TIMER_NOTIFICATION_ID,
    content: notificationContent(`${block.name} ✓`, `${block.startTime}–${block.endTime}`, {
      color: block.color, kind: TIMER_NOTIFICATION_ID, scheduledAt: date.getTime(), timer: true, url: "/schedule",
    }),
    trigger: dateTrigger(date),
  });
}

/** Scheduling under the same identifier replaces the notification. */
async function setTimerSoundAsync({ identifier, content }: Notifications.NotificationRequest, timer: boolean) {
  if (TIMER_SOUND === "default") return;
  await Notifications.scheduleNotificationAsync({
    identifier,
    content: notificationContent(content.title, content.body, { ...content.data, timer }),
    trigger: dateTrigger(new Date(Number(content.data?.scheduledAt))),
  });
}

function notificationContent(title: string | null, body: string | null, data: Record<string, unknown>): Notifications.NotificationContentInput {
  const color = typeof data.color === "string" ? data.color : null;
  return {
    title,
    body,
    sound: data.timer === true ? TIMER_SOUND : "default",
    color: color ?? undefined,
    attachments: colorAttachments(color),
    data,
  };
}

async function findScheduledAtAsync(time: number) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  return scheduled.find(({ content }) => (
    [TIME_BOX_NOTIFICATION_KIND, TIMER_NOTIFICATION_ID].includes(String(content.data?.kind)) && content.data?.scheduledAt === time
  ));
}

function dateTrigger(date: Date): Notifications.DateTriggerInput {
  return {
    type: Notifications.SchedulableTriggerInputTypes.DATE,
    date,
    channelId: Platform.OS === "android" ? DEFAULT_NOTIFICATION_CHANNEL_ID : undefined,
  };
}

function enqueue(task: () => Promise<void>) {
  const next = reconcileQueue.catch(() => undefined).then(task);
  reconcileQueue = next;
  return next;
}

async function reconcileTimeBoxNotificationsNowAsync(
  timeBoxes: TimedNotificationOccurrence[],
  options: ReconcileNotificationOptions,
) {
  if (Platform.OS !== "ios" && Platform.OS !== "android") return;
  if (options.shouldCancel?.()) return;

  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const existing = scheduled.filter(
    (notification) => [TIME_BOX_NOTIFICATION_KIND, "time-box-reminder"].includes(String(notification.content.data?.kind)),
  );
  const allowed = options.requestPermission === false
    ? await notificationsAreAllowedAsync()
    : await requestNotificationPermissionsAsync();
  if (!allowed) {
    for (const notification of existing) {
      if (options.shouldCancel?.()) return;
      await Notifications.cancelScheduledNotificationAsync(notification.identifier);
    }
    return;
  }

  const now = Date.now();
  const pending = timeBoxes.filter((box) => !box.completed);
  const desired = pending
    .flatMap((box) => createEvents(box, pending))
    .filter((event) => event.date.getTime() > now)
    .sort((first, second) => first.date.getTime() - second.date.getTime())
    .slice(0, MAX_SCHEDULED_EVENTS);
  const desiredByKey = new Map(desired.map((event) => [eventKey(event), event]));
  const retainedKeys = new Set<string>();

  for (const notification of existing) {
    if (options.shouldCancel?.()) return;
    const data = notification.content.data;
    const key = `${String(data?.occurrenceId)}:${String(data?.event)}:${String(data?.scheduledAt)}`;
    const desiredEvent = desiredByKey.get(key);
    if (
      data?.kind === TIME_BOX_NOTIFICATION_KIND
      && desiredEvent
      && notification.content.title === desiredEvent.title
      && notification.content.body === desiredEvent.body
      && (data.color ?? null) === desiredEvent.box.color
    ) {
      retainedKeys.add(key);
      continue;
    }
    await Notifications.cancelScheduledNotificationAsync(notification.identifier);
  }

  if (options.shouldCancel?.()) return;
  await prepareDefaultNotificationChannelAsync();
  for (const event of desired.filter((item) => !retainedKeys.has(eventKey(item)))) {
    if (options.shouldCancel?.()) return;
    await Notifications.scheduleNotificationAsync({
      content: notificationContent(event.title, event.body, {
        ...(event.box.color ? { color: event.box.color } : {}),
        kind: TIME_BOX_NOTIFICATION_KIND,
        occurrenceId: event.box.id,
        event: event.event,
        scheduledAt: event.date.getTime(),
        url: "/schedule",
      }),
      trigger: dateTrigger(event.date),
    });
  }
}

function createEvents(box: TimedNotificationOccurrence, boxes: TimedNotificationOccurrence[]): TimeBoxNotificationEvent[] {
  const startDate = dateAtTime(box.date, box.startTime);
  const endDate = endOf(box);
  const time = `${box.startTime}–${box.endTime}`;
  const events: TimeBoxNotificationEvent[] = [];
  if (box.notifyStart) events.push({ box, event: "start", date: startDate, title: box.title, body: time });

  const following = boxes
    .filter((other) => other !== box)
    .map((other) => ({ box: other, start: dateAtTime(other.date, other.startTime) }))
    .filter((other) => other.start >= endDate && toDateKey(other.start) === toDateKey(endDate))
    .sort((first, second) => first.start.getTime() - second.start.getTime());
  // A block that starts right away announces itself; two notifications at once say the same.
  const announced = following.some((other) => other.box.notifyStart && other.start.getTime() === endDate.getTime());
  if (box.notifyEnd && !announced) {
    const next = following[0]?.box;
    events.push({
      box,
      event: "end",
      date: endDate,
      title: `${box.title} ✓`,
      body: next ? i18n.t("timeBoxing.nextBlockNotification", { title: next.title, startTime: next.startTime }) : time,
    });
  }

  getTimeBoxBreakRanges(box.startTime, box.endTime, box.breakDurations).forEach((timeBoxBreak, index) => {
    events.push({
      box,
      event: `break-start-${index}`,
      date: dateAtOffset(box.date, box.startTime, timeBoxBreak.startOffset),
      title: i18n.t("timeBoxing.breakNotification", { minutes: timeBoxBreak.duration }),
      body: box.title,
    }, {
      box,
      event: `break-resume-${index}`,
      date: dateAtOffset(box.date, box.startTime, timeBoxBreak.endOffset),
      title: i18n.t("timeBoxing.resumeNotification", { title: box.title }),
      body: i18n.t("timeBoxing.untilTime", { endTime: box.endTime }),
    });
  });
  return events;
}

/** iOS cannot tint the app icon, so the block's colour comes as a thumbnail. */
function colorAttachments(color: string | null) {
  if (Platform.OS !== "ios" || !color) return undefined;
  try {
    const png = blockBadgePng(color);
    if (!png) return undefined;
    const directory = new Directory(Paths.cache, "notification-badges");
    directory.create({ idempotent: true, intermediates: true });
    // iOS moves the file away when it schedules, so every notification needs its own.
    const file = new File(directory, `${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}.png`);
    file.write(png);
    return [{ identifier: "block-color", url: file.uri, type: "public.png", typeHint: "public.png" }];
  } catch (error) {
    console.warn("Failed to add the block color to a notification", error);
    return undefined;
  }
}

function endOf(box: { date: string; startTime: string; endTime: string }) {
  return getTimeBoxDates(box.date, box.startTime, box.endTime).end;
}

function dateAtTime(dateKey: string, time: string) {
  const date = parseDateKey(dateKey);
  const [hours, minutes] = time.split(":").map(Number);
  date.setHours(hours, minutes, 0, 0);
  return date;
}

function dateAtOffset(dateKey: string, startTime: string, offset: number) {
  const date = parseDateKey(dateKey);
  date.setHours(0, timeToMinutes(startTime) + offset, 0, 0);
  return date;
}

function eventKey(event: TimeBoxNotificationEvent) {
  return `${event.box.id}:${event.event}:${event.date.getTime()}`;
}
