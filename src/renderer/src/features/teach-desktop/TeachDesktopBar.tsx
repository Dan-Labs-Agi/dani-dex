import { Button, Input, toast } from "@dani-dex/ui";
import { createSignal, Match, onCleanup, Show, Switch } from "solid-js";
import { appPort } from "../../app-port";
import { useI18n } from "../../i18n-context";
import "./teach-desktop.css";
import { discardTeachDesktop, startTeachDesktop, stopTeachDesktop } from "./teach-desktop-flow";

type Phase = "name" | "starting" | "recording" | "saving" | "denied" | "unsupported" | "error";

/** Records what the user does in any app on this computer, then hands the agent a request to turn it into a skill. */
export function TeachDesktopBar(props: { onClose: () => void; onRequest: (text: string) => void }) {
  const i18n = useI18n();
  const [phase, setPhase] = createSignal<Phase>("name");
  const [name, setName] = createSignal("");
  const [steps, setSteps] = createSignal(0);
  let recordingId = "";
  let recordingName = "";
  let closed = false;
  let poll: ReturnType<typeof setInterval> | undefined;
  const stopPolling = () => {
    if (poll !== undefined) clearInterval(poll);
    poll = undefined;
  };
  onCleanup(() => {
    closed = true;
    stopPolling();
    if (recordingId && phase() !== "saving") {
      void discardTeachDesktop(appPort(), recordingId).catch(() => undefined);
    }
  });

  const start = async () => {
    const label = name().trim();
    if (label === "" || phase() === "starting") return;
    setPhase("starting");
    try {
      const result = await startTeachDesktop(appPort(), label);
      if (closed) {
        if (result.kind === "recording") await discardTeachDesktop(appPort(), result.id);
        return;
      }
      if (result.kind !== "recording") {
        setPhase(result.kind);
        return;
      }
      recordingId = result.id;
      recordingName = result.name;
      setSteps(0);
      setPhase("recording");
      poll = setInterval(() => {
        appPort()
          .teachCaptureStatus()
          .then((status) => {
            if (!closed && phase() === "recording" && status.traceId === recordingId) {
              setSteps(status.steps);
              if (status.state === "error") stopPolling();
            }
          })
          .catch(() => undefined);
      }, 1000);
    } catch {
      setPhase("error");
    }
  };

  const stop = async () => {
    if (phase() !== "recording") return;
    stopPolling();
    setPhase("saving");
    try {
      const done = await stopTeachDesktop(appPort(), recordingId);
      recordingId = "";
      if (done.steps === 0) {
        toast(i18n.t("teachDesktop.tooShort"));
        await appPort()
          .teachDelete({ id: done.id })
          .catch(() => undefined);
      } else if (!closed) {
        props.onRequest(i18n.t("teachDesktop.request", { name: recordingName, id: done.id }));
        toast.success(i18n.t("teachDesktop.saved", { count: done.steps }));
      }
      if (!closed) props.onClose();
    } catch {
      if (recordingId) await discardTeachDesktop(appPort(), recordingId).catch(() => undefined);
      recordingId = "";
      setPhase("error");
    }
  };

  return (
    <fieldset class="teach-desktop-bar" aria-label={i18n.t("teachDesktop.title")}>
      <Switch>
        <Match when={phase() === "name" || phase() === "starting"}>
          <Input
            value={name()}
            placeholder={i18n.t("teachDesktop.namePlaceholder")}
            onInput={(event: InputEvent & { currentTarget: HTMLInputElement }) => setName(event.currentTarget.value)}
            onKeyDown={(event: KeyboardEvent) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void start();
              }
            }}
          />
          <Button type="button" disabled={name().trim() === "" || phase() === "starting"} onClick={() => void start()}>
            {i18n.t("teachDesktop.start")}
          </Button>
          <span class="teach-desktop-note">{i18n.t("teachDesktop.secretNote")}</span>
        </Match>
        <Match when={phase() === "recording" || phase() === "saving"}>
          <span class="teach-desktop-dot" aria-hidden="true" />
          <span class="teach-desktop-status">{i18n.t("teachDesktop.recording", { count: steps() })}</span>
          <Button type="button" disabled={phase() === "saving"} onClick={() => void stop()}>
            {i18n.t("teachDesktop.stop")}
          </Button>
        </Match>
        <Match when={phase() === "denied"}>
          <span class="teach-desktop-status">{i18n.t("teachDesktop.denied")}</span>
          <Button type="button" onClick={() => setPhase("name")}>
            {i18n.t("teachDesktop.tryAgain")}
          </Button>
        </Match>
        <Match when={phase() === "unsupported"}>
          <span class="teach-desktop-status">{i18n.t("teachDesktop.unsupported")}</span>
        </Match>
        <Match when={phase() === "error"}>
          <span class="teach-desktop-status">{i18n.t("teachDesktop.error")}</span>
          <Button type="button" onClick={() => setPhase("name")}>
            {i18n.t("teachDesktop.tryAgain")}
          </Button>
        </Match>
      </Switch>
      <Show when={phase() !== "saving"}>
        <Button type="button" variant="ghost" onClick={props.onClose}>
          {i18n.t("teachDesktop.cancel")}
        </Button>
      </Show>
    </fieldset>
  );
}
