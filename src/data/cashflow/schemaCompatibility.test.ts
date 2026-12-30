// @ts-nocheck -- Executed directly by Bun's test runner.
import { expect, test } from "bun:test";
import { createSyncDatabase } from "../../../tests/helpers/syncDatabase";
import { migrateCashflowDatabase } from "./schema";

test("a compatible future database keeps its schema version and pending data", async () => {
  const { db, sqlite } = await createSyncDatabase();
  try {
    sqlite.exec("PRAGMA user_version = 30; CREATE TABLE future_sync_state (payload TEXT); INSERT INTO future_sync_state VALUES ('pending');");
    await migrateCashflowDatabase(db);
    expect(sqlite.query("PRAGMA user_version").get().user_version).toBe(30);
    expect(sqlite.query("SELECT payload FROM future_sync_state").get().payload).toBe("pending");
  } finally { sqlite.close(); }
});

test("replaying the additive migration after a legacy version marker is safe", async () => {
  const { db, sqlite } = await createSyncDatabase();
  try {
    sqlite.exec("INSERT INTO app_preferences (key, value) VALUES ('pending-proof', 'keep'); PRAGMA user_version = 26;");
    await migrateCashflowDatabase(db);
    await migrateCashflowDatabase(db);
    expect(sqlite.query("PRAGMA user_version").get().user_version).toBe(29);
    expect(sqlite.query("SELECT value FROM app_preferences WHERE key = 'pending-proof'").get().value).toBe("keep");
    expect(sqlite.query("PRAGMA integrity_check").get().integrity_check).toBe("ok");
  } finally { sqlite.close(); }
});

test("a failed additive migration rolls back columns and version before a safe retry", async () => {
  const { db, sqlite } = await createSyncDatabase();
  try {
    sqlite.exec("ALTER TABLE items DROP COLUMN notify_start; ALTER TABLE items DROP COLUMN notify_end; PRAGMA user_version = 26; INSERT INTO app_preferences (key, value) VALUES ('pending-proof', 'keep');");
    const execute = db.execAsync;
    db.execAsync = async (sql) => {
      if (sql.includes("ADD COLUMN notify_end")) throw new Error("injected migration failure");
      return execute(sql);
    };
    await expect(migrateCashflowDatabase(db)).rejects.toThrow("injected migration failure");
    expect(sqlite.query("PRAGMA user_version").get().user_version).toBe(26);
    expect(sqlite.query("PRAGMA table_info(items)").all().some((column) => column.name.startsWith("notify_"))).toBe(false);
    expect(sqlite.query("SELECT value FROM app_preferences WHERE key = 'pending-proof'").get().value).toBe("keep");
    db.execAsync = execute;
    await migrateCashflowDatabase(db);
    expect(sqlite.query("PRAGMA user_version").get().user_version).toBe(29);
    expect(sqlite.query("PRAGMA integrity_check").get().integrity_check).toBe("ok");
  } finally { sqlite.close(); }
});

test("investment transfer migration flags transfers in and out of investment wallets", async () => {
  const { db, sqlite } = await createSyncDatabase();
  try {
    const now = "2026-10-01T00:00:00.000Z";
    sqlite.exec(`ALTER TABLE entries DROP COLUMN is_investment_transfer; PRAGMA user_version = 27;
      INSERT INTO managements (id, name, category, created_at, updated_at) VALUES
        ('cash', 'Cash', 'CASH', '${now}', '${now}'), ('stocks', 'Stocks', 'INVESTMENT', '${now}', '${now}');
      INSERT INTO categories (id, name, management_id, created_at, updated_at) VALUES
        ('out', 'Transfer Out', 'stocks', '${now}', '${now}');
      INSERT INTO entries (id, name, nominal, date, io, management_id, category_id, created_at, updated_at) VALUES
        ('to-stocks', 'Transfer to Stocks · BBCA', 100, '2026-10-01', 'Expenses', 'cash', NULL, '${now}', '${now}'),
        ('in-stocks', 'Transfer from Cash', 100, '2026-10-01', 'Income', 'stocks', NULL, '${now}', '${now}'),
        ('withdraw', 'Transfer from Stocks', 50, '2026-10-02', 'Income', 'cash', NULL, '${now}', '${now}'),
        ('web-out', 'Take profit', 50, '2026-10-02', 'Expenses', 'stocks', 'out', '${now}', '${now}'),
        ('lunch', 'Lunch', 20, '2026-10-02', 'Expenses', 'cash', NULL, '${now}', '${now}'),
        ('lookalike', 'Transfer to Stocksy', 10, '2026-10-02', 'Expenses', 'cash', NULL, '${now}', '${now}');
      INSERT INTO app_preferences (key, value) VALUES ('entry_sync_v1:r1:cursor', 'c'), ('entry_sync_v1:r1:bootstrapped', '1');`);
    await migrateCashflowDatabase(db);
    const flagged = sqlite.query("SELECT id FROM entries WHERE is_investment_transfer = 1 ORDER BY id").all().map((row) => row.id);
    expect(flagged).toEqual(["in-stocks", "to-stocks", "web-out", "withdraw"]);
    expect(sqlite.query("SELECT key FROM app_preferences WHERE key LIKE 'entry_sync_v1:%'").all().map((row) => row.key)).toEqual(["entry_sync_v1:r1:bootstrapped"]);
    expect(sqlite.query("PRAGMA user_version").get().user_version).toBe(29);
  } finally { sqlite.close(); }
});

test("recurring rules gain their repeat day and are read from the server again", async () => {
  const { db, sqlite } = await createSyncDatabase();
  try {
    const now = "2026-10-01T00:00:00.000Z";
    for (const column of ["day_of_week", "day_of_month", "month_of_year", "end_date", "active"]) sqlite.exec(`ALTER TABLE recurring_entries DROP COLUMN ${column}`);
    sqlite.exec(`PRAGMA user_version = 28;
      INSERT INTO managements (id, name, created_at, updated_at) VALUES ('cash', 'Cash', '${now}', '${now}');
      INSERT INTO recurring_entries (id, name, nominal, io, management_id, frequency, next_date, created_at, updated_at)
        VALUES ('rent', 'Rent', 100, 'Expenses', 'cash', 'monthly', '2026-10-31', '${now}', '${now}');`);
    await migrateCashflowDatabase(db);
    expect(sqlite.query("SELECT next_date, day_of_month, end_date, active FROM recurring_entries").get())
      .toEqual({ next_date: "2026-10-31", day_of_month: null, end_date: null, active: 1 });
    expect(sqlite.query("SELECT count(*) AS count FROM sync_metadata_versions WHERE area = 'recurring'").get().count).toBe(0);
  } finally { sqlite.close(); }
});
