import { expoClient } from "@better-auth/expo/client";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";

export const authBaseURL = process.env.EXPO_PUBLIC_BETTER_AUTH_URL ?? "https://cashflow-notion.vercel.app";

// iOS can start the app in the background while the phone is locked, when the
// keychain refuses reads. better-auth reads it during import, so a throw here
// crashes before the first render and expo-updates discards the OTA for good.
const storage = {
  getItem(key: string) {
    try {
      return SecureStore.getItem(key);
    } catch (error) {
      console.warn("[auth] secure storage is unavailable", error);
      return null;
    }
  },
  setItem: (key: string, value: string) => SecureStore.setItem(key, value),
};

export const authClient = createAuthClient({
  baseURL: authBaseURL,
  plugins: [
    expoClient({
      scheme: "ethos",
      storagePrefix: "ethos",
      storage,
    }),
  ],
});
