import { useEffect, useRef } from "react";
import { Alert, Linking, Platform } from "react-native";
import { router } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useTranslation } from "react-i18next";

import { authClient } from "@/lib/auth-client";
import { getPreference, setPreference } from "@/lib/preferences";

const APP_STORE_URL = "https://apps.apple.com/app/id6787773622";
const UPDATE_PROMPT_COOLDOWN_MS = 24 * 60 * 60 * 1000;

// Explicit sign-out resets this store to "{}". A leftover session token means
// the session was dropped without the user asking (e.g. local cookie expiry).
function hasLeftoverSessionCookie() {
  try {
    const stored = JSON.parse(SecureStore.getItem("ethos_cookie") ?? "{}") as Record<string, unknown>;
    return Object.keys(stored).some((key) => key.includes("session_token"));
  } catch {
    return false;
  }
}

function openAppStore() {
  Linking.openURL(APP_STORE_URL).catch((error) => console.warn("[session] failed to open App Store", error));
}

export function SessionRecoveryPrompt() {
  const { t } = useTranslation();
  const { data: session, isPending, error } = authClient.useSession();
  const checked = useRef(false);

  useEffect(() => {
    if (checked.current || isPending) return;
    checked.current = true;

    const canUpdate = Platform.OS === "ios";
    const update = { text: t("sessionRecovery.update"), onPress: openAppStore };

    if (!session?.user && !error && hasLeftoverSessionCookie()) {
      Alert.alert(t("sessionRecovery.signedOutTitle"), t(canUpdate ? "sessionRecovery.signedOutUpdateMessage" : "sessionRecovery.signedOutMessage"), [
        ...(canUpdate ? [update] : [{ text: t("sessionRecovery.later"), style: "cancel" as const }]),
        { text: t("sessionRecovery.signIn"), onPress: () => router.push("/auth") },
      ]);
      return;
    }

    if (!canUpdate) return;
    getPreference("appUpdatePromptLastShownAt")
      .then(async (lastShownAt) => {
        if (lastShownAt && Date.now() - Date.parse(lastShownAt) < UPDATE_PROMPT_COOLDOWN_MS) return;
        await setPreference("appUpdatePromptLastShownAt", new Date().toISOString());
        Alert.alert(t("sessionRecovery.updateTitle"), t("sessionRecovery.updateMessage"), [
          { text: t("sessionRecovery.later"), style: "cancel" },
          update,
        ]);
      })
      .catch((promptError) => console.warn("[session] failed to show update prompt", promptError));
  }, [error, isPending, session?.user, t]);

  return null;
}
