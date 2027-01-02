import { router } from "expo-router";
import { useEffect } from "react";
import { AppState } from "react-native";
import { whenUnlocked } from "@/features/app-lock/model/app-lock";
import { dashNative } from "./dash-native";
// Registers Dash as the glasses' phone control before the glasses screen can open.
import "./glasses-runner";

/** Opens the Dash screen when the widget or the Quick Settings tile asked for a session. */
export function useDashStartRequest(): void {
  useEffect(() => {
    if (!dashNative) return;
    const open = () => {
      if (dashNative?.hasStartRequest()) whenUnlocked(() => router.navigate("/settings/dash"));
    };
    open();
    const subscriptions = [AppState.addEventListener("change", (next) => next === "active" && open())];
    if (dashNative.ios) subscriptions.push(dashNative.addListener("onStartRequest", open));
    return () => {
      for (const subscription of subscriptions) subscription.remove();
    };
  }, []);
}
