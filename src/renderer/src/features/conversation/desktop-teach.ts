import type { AppTranslate } from "@openbot/i18n";
import { createSignal } from "solid-js";
import { desktopTeachFile, desktopTeachSteps } from "./desktop-teach-message";

export interface DesktopTeachDeps {
  t: AppTranslate;
  sendCardFile: (body: string, file: File) => Promise<boolean>;
  addPageText: (text: string) => void;
  reportError: (error: unknown, fallback: string) => void;
  reportNotice: (message: string) => void;
}

/** A desktop recording needs the app that runs on this computer, so a remote server has none. */
export function desktopTeachAvailable(): boolean {
  return typeof window.openbot?.desktopTeach?.start === "function";
}

export function createDesktopTeach(deps: DesktopTeachDeps) {
  const [startedAt, setStartedAt] = createSignal<number | null>(null);
  const [pending, setPending] = createSignal(false);

  async function start(): Promise<void> {
    if (startedAt() !== null || pending() || !desktopTeachAvailable()) return;
    setPending(true);
    try {
      await window.openbot.desktopTeach.start();
      setStartedAt(Date.now());
    } catch (error) {
      deps.reportError(error, deps.t("browser.desktopTeach.error.start"));
    } finally {
      setPending(false);
    }
  }

  async function stop(save: boolean): Promise<void> {
    if (startedAt() === null || pending()) return;
    setPending(true);
    try {
      const screens = await window.openbot.desktopTeach.stop({ save });
      setStartedAt(null);
      if (!save) return;
      if (screens.length === 0) {
        deps.reportNotice(deps.t("browser.desktopTeach.error.empty"));
        return;
      }
      const message = deps.t("browser.desktopTeach.message");
      if (await deps.sendCardFile(message, desktopTeachFile(deps.t, screens))) return;
      deps.addPageText(`${message}\n\n${desktopTeachSteps(deps.t, screens)}`);
    } catch (error) {
      deps.reportError(error, deps.t("browser.desktopTeach.error.stop"));
      await window.openbot.desktopTeach.stop({ save: false }).catch(() => undefined);
    } finally {
      setPending(false);
    }
  }

  return { startedAt, pending, start, stop, discard: () => void stop(false) };
}
