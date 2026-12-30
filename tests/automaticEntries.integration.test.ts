// @ts-nocheck -- Bun SQLite with mocked external transport/native image IO.
import { expect, mock, test } from "bun:test";
import { createSyncDatabase } from "./helpers/syncDatabase";

class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }
let transport: (method: string, path: string, body?: any) => Promise<any>;
mock.module("react-native", () => ({ Platform: { OS: "ios" } }));
mock.module("../src/lib/api/client", () => ({
  ApiError,
  apiGet: (path) => transport("GET", path),
  apiPost: (path, body) => transport("POST", path, body),
  apiPatch: (path, body) => transport("PATCH", path, body),
  apiPut: (path, body) => transport("PUT", path, body),
  apiDelete: (path) => transport("DELETE", path),
  apiUploadFile: (path, body) => transport("UPLOAD", path, body),
}));
mock.module("../src/lib/walletImages", () => ({
  isOwnedWalletImage: () => false, walletImageUploadMetadata: () => null, deleteOwnedWalletImage: () => undefined,
}));
const { syncNow } = await import("../src/lib/sync/syncEngine");
const { materializeDueRecurringEntries } = await import("../src/data/cashflow/repository");
const { addDaysToDateKey, toDateKey } = await import("../src/lib/date");

const stamp = "2026-10-02T10:00:00.000Z";
const today = toDateKey(new Date());
const day = (offset) => addDaysToDateKey(today, offset);

async function phone({ remoteId = "rule", localId = "recurring-rule", nextDate = day(-1), ...columns } = {}) {
  const value = await createSyncDatabase();
  value.sqlite.query("INSERT INTO managements (id, remote_id, name, created_at, updated_at, sync_status) VALUES ('wallet', 'remote-wallet', 'Wallet', ?, ?, 'synced')").run(stamp, stamp);
  value.sqlite.query(`INSERT INTO recurring_entries (id, remote_id, name, nominal, io, management_id, frequency, next_date, end_date, active, created_at, updated_at, sync_status)
    VALUES (?, ?, 'Coffee', 100, 'Expenses', 'wallet', 'daily', ?, ?, ?, ?, ?, 'synced')`)
    .run(localId, remoteId, nextDate, columns.endDate ?? null, columns.active ?? 1, stamp, stamp);
  return value;
}

/** Keeps the entry semantics of the server that matter here: ids, ifAbsent and cursors. */
function server() {
  const entries = new Map();
  const uploads = [];
  let clock = Date.parse("2027-01-01T00:00:00.000Z");
  const touch = () => new Date(clock += 1000).toISOString();
  const rule = { id: "rule", name: "Coffee", nominal: 100, io: "Expenses", frequency: "daily", startDate: day(-1),
    endDate: null, lastGenerated: null, dayOfWeek: null, dayOfMonth: null, monthOfYear: null, active: true, categoryId: null, createdAt: stamp, updatedAt: stamp };
  return {
    entries, uploads, rule, touch,
    handle: async (method, path, body) => {
      if (path === "/sync/capabilities") return { lifeFlow: 1, metadata: 0 };
      if (path === "/managements" && method === "GET") return [{ id: "remote-wallet", name: "Wallet", createdAt: stamp, updatedAt: stamp }];
      if (path === "/lifeflow/sync") return { entities: body.entities };
      if (path.startsWith("/entries/sync") && method === "GET") return { entries: [...entries.values()], hasMore: false, nextCursor: "cursor" };
      if (path === "/entries/sync") return { results: body.mutations.map((mutation) => {
        uploads.push(mutation);
        const id = mutation.entryId ?? mutation.clientId;
        const existing = entries.get(id);
        if (existing && mutation.ifAbsent) {
          const acknowledged = { ...existing };
          entries.set(id, { ...existing, updatedAt: touch() });
          return { mutationId: mutation.mutationId, ok: true, entry: acknowledged };
        }
        const entry = { originalNominal: null, originalCurrency: null, exchangeRateToIdr: null, exchangeRateAt: null,
          createdAt: stamp, deletedAt: null, ...existing, ...mutation.data, id, updatedAt: touch() };
        entries.set(id, entry);
        return { mutationId: mutation.mutationId, ok: true, entry };
      }) };
      if (path.startsWith("/recurring?")) return [rule];
      if (path.startsWith("/recurring/") && method !== "GET") return Object.assign(rule, body, { updatedAt: touch() });
      if (method === "GET") return [];
      throw new Error(`Unexpected transport ${method} ${path}`);
    },
  };
}
const live = (sqlite) => sqlite.query("SELECT date FROM entries WHERE deleted_at IS NULL ORDER BY date").all().map((row) => row.date);

test("two phones and the server end up with one entry per occurrence", async () => {
  const remote = server();
  transport = remote.handle;
  const first = await phone();
  const second = await phone({ localId: "recurring-rule-other-phone" });
  try {
    expect(await materializeDueRecurringEntries(first.db, "wallet")).toHaveLength(2);
    expect(await materializeDueRecurringEntries(second.db, "wallet")).toHaveLength(2);
    for (const { db } of [first, second, first, second]) expect((await syncNow(db)).errors).toBe(0);
    expect([...remote.entries.keys()].sort()).toEqual([`auto-rule-${day(-1)}`, `auto-rule-${today}`].sort());
    for (const { db, sqlite } of [first, second]) {
      expect(live(sqlite)).toEqual([day(-1), today]);
      expect(sqlite.query("SELECT count(*) AS count FROM entries WHERE sync_status <> 'synced'").get().count).toBe(0);
      expect(await materializeDueRecurringEntries(db, "wallet")).toHaveLength(0);
    }
  } finally { first.sqlite.close(); second.sqlite.close(); }
});

test("a late phone does not undo an edit or a delete made elsewhere", async () => {
  const remote = server();
  transport = remote.handle;
  const { db, sqlite } = await phone();
  try {
    const known = (date, extra) => remote.entries.set(`auto-rule-${date}`, { id: `auto-rule-${date}`, name: "Coffee", nominal: 100, originalNominal: 100,
      originalCurrency: "IDR", exchangeRateToIdr: 1, exchangeRateAt: null, categoryId: null, date, io: "Expenses", createdAt: stamp, updatedAt: stamp, deletedAt: null, ...extra });
    known(day(-1), { nominal: 250 });
    known(today, { deletedAt: stamp });
    await materializeDueRecurringEntries(db, "wallet");
    await syncNow(db);
    await syncNow(db);
    expect(remote.uploads.every((mutation) => mutation.ifAbsent)).toBe(true);
    expect(remote.entries.get(`auto-rule-${day(-1)}`).nominal).toBe(250);
    expect(remote.entries.get(`auto-rule-${today}`).deletedAt).toBe(stamp);
    expect(sqlite.query("SELECT date, nominal FROM entries WHERE deleted_at IS NULL").all()).toEqual([{ date: day(-1), nominal: 250 }]);
  } finally { sqlite.close(); }
});

test("an automatic entry edited before its first upload is sent as a real change", async () => {
  const remote = server();
  transport = remote.handle;
  const { db, sqlite } = await phone({ nextDate: today });
  try {
    await materializeDueRecurringEntries(db, "wallet");
    sqlite.query("UPDATE entries SET nominal = 175, updated_at = ?").run("2099-01-01T00:00:00.000Z");
    await syncNow(db);
    expect(remote.uploads[0].ifAbsent).toBeUndefined();
    expect(remote.entries.get(`auto-rule-${today}`).nominal).toBe(175);
  } finally { sqlite.close(); }
});

test("a lost upload response does not block the next sync", async () => {
  const remote = server();
  const { db, sqlite } = await phone({ nextDate: today });
  try {
    let drop = true;
    transport = async (method, path, body) => {
      const result = await remote.handle(method, path, body);
      if (drop && path === "/entries/sync" && method === "POST") { drop = false; throw new ApiError(503, "lost"); }
      return result;
    };
    await materializeDueRecurringEntries(db, "wallet");
    await syncNow(db);
    expect((await syncNow(db)).errors).toBe(0);
    expect(live(sqlite)).toEqual([today]);
  } finally { sqlite.close(); }
});

test("a date the server already generated is not generated again on the phone", async () => {
  const remote = server();
  transport = remote.handle;
  Object.assign(remote.rule, { lastGenerated: today, updatedAt: remote.touch() });
  const { db, sqlite } = await phone({ nextDate: day(1) });
  try {
    await syncNow(db);
    expect(sqlite.query("SELECT next_date FROM recurring_entries").get().next_date).toBe(day(1));
    expect(await materializeDueRecurringEntries(db, "wallet")).toHaveLength(0);
  } finally { sqlite.close(); }
});

test("paused rules, passed end dates and entries from older app versions generate nothing extra", async () => {
  const paused = await phone({ active: 0 });
  const ended = await phone({ nextDate: day(-3), endDate: day(-2) });
  const upgraded = await phone();
  try {
    expect(await materializeDueRecurringEntries(paused.db, "wallet")).toHaveLength(0);
    expect((await materializeDueRecurringEntries(ended.db, "wallet")).length).toBe(2);
    expect(live(ended.sqlite)).toEqual([day(-3), day(-2)]);
    expect(await materializeDueRecurringEntries(ended.db, "wallet")).toHaveLength(0);
    upgraded.sqlite.query("INSERT INTO entries (id, name, nominal, io, date, management_id, created_at, updated_at) VALUES ('entry-random', 'Coffee', 100, 'Expenses', ?, 'wallet', ?, ?)").run(day(-1), stamp, stamp);
    expect(await materializeDueRecurringEntries(upgraded.db, "wallet")).toHaveLength(1);
    expect(live(upgraded.sqlite)).toEqual([day(-1), today]);
  } finally { for (const { sqlite } of [paused, ended, upgraded]) sqlite.close(); }
});
