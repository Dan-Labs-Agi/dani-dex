import { Typography } from "heroui-native";
import { SettingsRow, SettingsSection } from "@/features/settings/components/settings-content";
import { useText } from "@/shared/lib/text";
import { type ControlState, dashNative } from "../model/dash-native";
import { stopDash } from "../model/dash-session";

const WORKING = {
  startingTunnel: "mobile.settings.dash.ios.state.startingTunnel",
  connecting: "mobile.settings.dash.ios.state.connecting",
  checkingReadiness: "mobile.settings.dash.ios.state.checkingReadiness",
  stopping: "mobile.settings.dash.ios.state.stopping",
} as const;

/** The names of the problems come from `PhoneControl.framework`. */
const ISSUES = {
  tunnel: "mobile.settings.dash.ios.issue.tunnel",
  pairing: "mobile.settings.dash.ios.issue.pairing",
  developerMode: "mobile.settings.dash.ios.issue.developerMode",
  unlockPhone: "mobile.settings.dash.ios.issue.unlockPhone",
  prepareServices: "mobile.settings.dash.ios.issue.prepareServices",
  localNetwork: "mobile.settings.dash.ios.issue.localNetwork",
  unreachable: "mobile.settings.dash.ios.issue.unreachable",
  anotherSession: "mobile.settings.dash.ios.issue.anotherSession",
  incompatibleRuntime: "mobile.settings.dash.ios.issue.incompatibleRuntime",
  screenUnavailable: "mobile.settings.dash.ios.issue.screenUnavailable",
  inputUnavailable: "mobile.settings.dash.ios.issue.inputUnavailable",
  portraitRequired: "mobile.settings.dash.ios.issue.portraitRequired",
  connectionLost: "mobile.settings.dash.ios.issue.connectionLost",
  invalidSelection: "mobile.settings.dash.ios.issue.pairing",
} as const;

const has = <T extends object>(all: T, name: string | null): name is string & keyof T => name !== null && name in all;

/** The setup of phone control on an iPhone: its state, the pairing code and what to do next. */
export function IosControlSection({ connection }: { connection: ControlState | null }) {
  const { t } = useText();
  const { state, detail } = connection ?? { state: "idle", detail: null };
  const connect = (pairing: boolean) => void dashNative?.ios?.connectControl(pairing).catch(() => undefined);
  const disconnect = () => {
    stopDash();
    void dashNative?.ios?.disconnectControl().catch(() => undefined);
  };

  const text = (() => {
    if (state === "ready") return t("mobile.settings.dash.controlOn");
    if (state === "pairing") return detail ?? t("mobile.settings.dash.ios.state.connecting");
    if (state === "pairingRequired") return t("mobile.settings.dash.ios.state.pairingRequired");
    if (state === "chooseDevice") return t("mobile.settings.dash.ios.state.chooseDevice");
    if (state === "needsAction")
      return t(has(ISSUES, detail) ? ISSUES[detail] : "mobile.settings.dash.ios.issue.failed");
    return t(has(WORKING, state) ? WORKING[state] : "mobile.settings.dash.ios.state.idle");
  })();
  const footer = t(
    state === "ready"
      ? "mobile.settings.dash.ios.hint"
      : state === "pairing" || state === "pairingRequired" || state === "chooseDevice"
        ? "mobile.settings.dash.ios.pairingSteps"
        : "mobile.settings.dash.ios.setupSteps",
  );

  return (
    <SettingsSection title={t("mobile.settings.dash.setup")} footer={footer}>
      <SettingsRow>
        <Typography.Paragraph
          accessibilityRole={state === "needsAction" ? "alert" : undefined}
          className={state === "pairing" && detail ? "text-2xl tracking-widest" : undefined}
          selectable={state === "pairing"}
        >
          {text}
        </Typography.Paragraph>
      </SettingsRow>
      {state === "idle" || state === "needsAction" ? (
        <SettingsRow disclosure={false} onPress={() => connect(false)}>
          <Typography.Paragraph>
            {t(state === "idle" ? "mobile.settings.dash.ios.connect" : "mobile.settings.dash.ios.retry")}
          </Typography.Paragraph>
        </SettingsRow>
      ) : null}
      {state === "pairingRequired" || state === "chooseDevice" || state === "needsAction" ? (
        <SettingsRow disclosure={false} onPress={() => connect(true)}>
          <Typography.Paragraph>{t("mobile.settings.dash.ios.pair")}</Typography.Paragraph>
        </SettingsRow>
      ) : null}
      {state !== "idle" && state !== "needsAction" && state !== "stopping" ? (
        <SettingsRow disclosure={false} onPress={disconnect}>
          <Typography.Paragraph className="text-danger-text">
            {t(state === "ready" ? "mobile.settings.dash.ios.disconnect" : "common.cancel")}
          </Typography.Paragraph>
        </SettingsRow>
      ) : null}
    </SettingsSection>
  );
}
