import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { dashNative, phoneControlSupported } from "./dash-native";
import type { ControlState } from "./ios-phone";

const RECONNECT_MS = 5_000;
const CONNECTING = ["startingTunnel", "connecting", "checkingReadiness"];

/** Whether Dash may use the phone. `connection` is the state of the iPhone's own setup, null on Android. */
export function usePhoneControl() {
  const [ready, setReady] = useState(() => phoneControlSupported && dashNative?.isEnabled() === true);
  const [connection, setConnection] = useState<ControlState | null>(null);
  /** Nobody knows yet whether the connection comes up by itself. */
  const [waking, setWaking] = useState(() => phoneControlSupported && dashNative?.ios !== undefined);
  const asked = useRef(false);

  // The owner turns Dash Controls on in Android's settings and comes back.
  useEffect(() => {
    if (!phoneControlSupported || dashNative?.ios) return;
    const subscription = AppState.addEventListener("change", (next) => {
      if (next !== "active") return;
      // Android connects the service a moment after the switch is turned on.
      const until = Date.now() + RECONNECT_MS;
      const check = () => {
        const enabled = dashNative?.isEnabled() === true;
        setReady(enabled);
        if (!enabled && Date.now() < until) timer = setTimeout(check, 500);
      };
      clearTimeout(timer);
      check();
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    const ios = dashNative?.ios;
    if (!phoneControlSupported || !dashNative || !ios) return;
    let current = true;
    const show = ({ state, detail }: ControlState) => {
      if (!current) return;
      setConnection({ state, detail });
      setReady(state === "ready");
      if (state !== "idle") setWaking(false);
    };
    const subscription = dashNative.addListener("onControl", show);
    ios
      .controlState()
      .then((found) => {
        show(found);
        if (!current) return;
        // Once the setup is done, opening the screen is enough.
        if (!found.known || found.state !== "idle" || asked.current) return setWaking(false);
        asked.current = true;
        return ios.connectControl(false);
      })
      .catch(() => current && setWaking(false));
    return () => {
      current = false;
      subscription.remove();
    };
  }, []);

  /** The connection may be ready in a moment, so a session that starts now would miss it. */
  const connecting = waking || (connection !== null && CONNECTING.includes(connection.state));
  return { ready, connection, connecting };
}
