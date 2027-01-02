import { setGlassesPhoneRunner } from "@/features/glasses/model/glasses-phone-runner";
import { chatSignedIn } from "../chatgpt/account";
import { loadDashChoice, loadDashKey, pickProvider } from "./dash-key";
import { dashNative, phoneControlSupported } from "./dash-native";
import { offeredProviders, startDash, stopDash } from "./dash-session";

/** The name of the app in front, for the glasses to say. */
async function appInFront(): Promise<string | null> {
  if (!dashNative) return null;
  const { app } = await dashNative.state();
  return (await dashNative.apps()).find(([, pkg]) => pkg === app)?.[0] ?? null;
}

// The glasses hand a spoken task to Dash, which runs it as a typed one.
if (dashNative && (!dashNative.ios || phoneControlSupported))
  setGlassesPhoneRunner({
    run(text, report) {
      const start = async () => {
        if (!dashNative?.isEnabled())
          return report.ended(
            dashNative?.ios ? "Connect phone control on the Dash screen first" : "Turn on Dash Controls first",
          );
        const [gemini, openrouter, saved] = await Promise.all([
          loadDashKey("gemini"),
          loadDashKey("openrouter"),
          loadDashChoice(),
        ]);
        const keys = { gemini, openrouter };
        const signedIn = chatSignedIn();
        const provider = pickProvider(saved, offeredProviders, (candidate) => keys[candidate] !== null);
        const key = provider === "chatgpt" ? (signedIn ? "account" : null) : keys[provider];
        if (!key) return report.ended("Add a key on the Dash screen first");
        await startDash(provider, key, true, {
          text,
          started: report.started,
          acted: () => void appInFront().then(report.step, () => report.step(null)),
          ended: report.ended,
        });
      };
      start().catch(() => report.ended("Dash couldn’t start"));
    },
    stop: () => stopDash(),
  });
