// @ts-nocheck -- Executed directly by Bun's test runner.
import { expect, mock, test } from "bun:test";

let locked = true;
const cookie = JSON.stringify({ "better-auth.session_token": { value: "token", expires: null } });
const session = JSON.stringify({ user: { id: "u1" }, session: { id: "s1", expiresAt: "2999-01-01T00:00:00.000Z" } });

mock.module("react-native", () => ({
  Platform: { OS: "ios" },
  AppState: { addEventListener: () => ({ remove() {} }) },
}));
mock.module("expo-constants", () => ({ default: { expoConfig: { scheme: "ethos" } } }));
mock.module("expo-linking", () => ({ createURL: () => "ethos://" }));
mock.module("expo-network", () => ({ addNetworkStateListener: () => ({ remove() {} }) }));
mock.module("expo-secure-store", () => ({
  getItem: (key: string) => {
    if (locked) throw new Error("User interaction is not allowed.");
    return key === "ethos_cookie" ? cookie : key === "ethos_session_data" ? session : null;
  },
  setItem: () => {
    if (locked) throw new Error("User interaction is not allowed.");
  },
}));

test("starting while the phone is locked does not crash, and the cookie returns after unlock", async () => {
  const { authClient } = await import("./auth-client");
  expect(authClient.getCookie()).toBe("");
  locked = false;
  expect(authClient.getCookie()).toBe("better-auth.session_token=token");
});
