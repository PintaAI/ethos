// @ts-nocheck -- Executed directly by Bun's test runner.
import { expect, mock, test } from "bun:test";

mock.module("react-native", () => ({ Platform: { OS: "ios" } }));
mock.module("@/lib/walletImages", () => ({ deleteOwnedWalletImage: async () => undefined }));
const { buildAnalytics, buildStats } = await import("./repository");

const entry = (id, io, nominal, isInvestmentTransfer = false) => ({
  id, name: id, nominal, io, isInvestmentTransfer, date: "2020-01-15", category: io === "Expenses" ? "Food" : null,
  categoryColor: null, categoryIcon: null, createdBy: null, originalNominal: null, originalCurrency: null,
  exchangeRateToIdr: null, exchangeRateAt: null,
});

test("investment transfers are excluded from income and expense summaries", () => {
  const entries = [
    entry("salary", "Income", 1000),
    entry("lunch", "Expenses", 100),
    entry("to-stocks", "Expenses", 500, true),
    entry("from-stocks", "Income", 200, true),
  ];
  const stats = buildStats(entries);
  expect([stats.totalIncome, stats.totalExpenses, stats.balance]).toEqual([1000, 100, 900]);
  const analytics = buildAnalytics(entries, []);
  expect(analytics.summary).toEqual({ totalIncome: 1000, totalExpenses: 100, balance: 900, entryCount: 2 });
  expect(analytics.byMonth).toEqual([{ month: "2020-01", monthLabel: expect.any(String), income: 1000, expenses: 100 }]);
});
