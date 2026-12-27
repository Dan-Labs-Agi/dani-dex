import type { AgentModelId, AgentProviderId, AgentReasoningEffort } from "@dani-dex/contracts/ipc";
import type { AppTextKey } from "@dani-dex/i18n";
import { ConfirmDialog } from "@dani-dex/ui";
import type { AgentFolderCalls } from "@dani-dex/ui/features/conversation/AgentFolders";
import type { TasksComposerSlots } from "@dani-dex/ui/features/tasks/TasksPage";
import { currentText, useText } from "@dani-dex/ui/text";
import { createSignal, merge } from "solid-js";
import { actionToast } from "../../action-toast";
import { ComposerModeControl, ComposerModelControl } from "../conversation/ComposerRuntimeControls";
import { StartStrip } from "../conversation/ComposerStartStrip";
import { useConversationController } from "../conversation/conversation-controller-context";
import { agentConversationKey } from "../conversation/conversation-keys";
import type { ComposerControlsScope } from "../conversation/conversation-scope";
import type { ComposerControlsProps } from "../conversation/conversation-types";
import { createSettingsStore } from "../conversation/stores/settings-store";
import { createSkillsStore } from "../conversation/stores/skills-store";

export interface StartComposer extends TasksComposerSlots {
  start: <T>(agentId: string, serverId: string, call: () => Promise<T>) => Promise<T>;
}

export interface StartComposerTarget {
  agentId: () => string;
  runningThreads: () => number;
  startWaiting: (agentId: string) => void;
}

export function createStartComposer(
  host: ComposerControlsProps,
  target: Pick<StartComposerTarget, "startWaiting">,
): StartComposer {
  const { t } = useText();
  const { resources } = useConversationController();
  const [settingsProvider, setSettingsProvider] = createSignal<AgentProviderId>("codex");
  const [settingsModel, setSettingsModel] = createSignal<AgentModelId>("gpt-6-luna");
  const [settingsReasoning, setSettingsReasoning] = createSignal<AgentReasoningEffort>("medium");

  const { runtimeSettingsSaveTails: tails } = resources;
  const saves = new Map<string, Promise<AppTextKey | undefined>>();
  const keyOf = (agentId: string, serverId = host.server?.id ?? "local") => agentConversationKey(serverId, agentId);
  function track(agentId: string, save: Promise<unknown>, failure: AppTextKey): void {
    const key = keyOf(agentId);
    const earlier = saves.get(key);
    const result = save.then(
      (saved) => (saved === false ? failure : undefined),
      () => failure,
    );
    const all = Promise.all([earlier, result]).then(([before, last]) => last ?? before);
    saves.set(key, all);
    void all.then(() => {
      if (saves.get(key) === all) saves.delete(key);
    });
  }

  function afterStart<T>(agentId: string, save: () => Promise<T>): Promise<T> {
    target.startWaiting(agentId);
    const queued = tails.get(keyOf(agentId));
    return queued ? queued.then(save) : save();
  }

  async function start<T>(agentId: string, serverId: string, call: () => Promise<T>): Promise<T> {
    const key = keyOf(agentId, serverId);
    const own = saves.get(key);
    const queued = tails.get(key);
    let release!: (settingsSaved: boolean) => void;
    const tail = new Promise<boolean>((resolve) => {
      release = resolve;
    });
    tails.set(key, tail);
    let settingsSaved = true;
    try {
      if (own || queued) {
        const [failure, saved = true] = await Promise.all([own, queued]);
        settingsSaved = saved;
        const unsaved = failure ?? (saved ? undefined : "composer.error.changeModel");
        if (unsaved) throw new Error(currentText().t(unsaved));
      }
      return await call();
    } finally {
      release(settingsSaved);
      if (tails.get(key) === tail) tails.delete(key);
    }
  }

  const props: ComposerControlsProps = merge(host, {
    get onUpdateAgentPermissions() {
      const update = host.onUpdateAgentPermissions;
      return (
        update &&
        ((input: Parameters<typeof update>[0]) => {
          const save = afterStart(input.agentId, () => update(input));
          track(input.agentId, save, "composer.mode.failed");
          return save;
        })
      );
    },
  });
  const settings = createSettingsStore({
    props,
    runtimeSettingsAttempts: resources.runtimeSettingsAttempts,
    runtimeSettingsSaveTails: tails,
    settingsProvider,
    setSettingsProvider,
    settingsModel,
    setSettingsModel,
    settingsReasoning,
    setSettingsReasoning,
    setComposerError: (message) => {
      if (message) actionToast.error(message);
    },
    viewIsMounted: () => true,
    async saveAgentPatch(updates, agentId = host.agent?.id) {
      if (!agentId) return false;
      if ("fastMode" in updates) {
        const save = afterStart(agentId, () => host.onUpdateAgent(agentId, updates));
        track(agentId, save, "composer.error.changeFastMode");
        await save;
      } else await host.onUpdateAgent(agentId, updates);
      return true;
    },
  });
  const { installedSkills, installedSkillsLoadFailed } = createSkillsStore({ props, settingsOpen: () => false });

  function choose(change: () => Promise<boolean>, failure: AppTextKey): Promise<boolean> {
    if (!host.agent) return change();
    const { id, name } = host.agent;
    target.startWaiting(id);
    const save = change();
    track(id, save, failure);
    void save.then((saved) => {
      if (!saved && host.agent?.id !== id) actionToast.error(t(failure), { description: name });
    });
    return save;
  }
  const folderCalls = (calls: AgentFolderCalls): AgentFolderCalls => ({
    ...calls,
    choose: (agentId, replace) => afterStart(agentId, () => calls.choose(agentId, replace)),
    add: (agentId, path) => afterStart(agentId, () => calls.add(agentId, path)),
    remove: (agentId, path) => afterStart(agentId, () => calls.remove(agentId, path)),
  });
  const scope: ComposerControlsScope = {
    props,
    agentActivity: () => (props.activeTurnId ? "Working" : null),
    runningTurnRuntime: () => null,
    fastMode: settings.fastMode,
    ultrafast: settings.ultrafast,
    fastModeChange: settings.fastModeChange,
    selectAndConfirmModel: (...choice) =>
      choose(() => settings.selectAndConfirmModel(...choice), "composer.error.changeModel"),
    selectAndConfirmReasoning: (effort) =>
      choose(() => settings.selectAndConfirmReasoning(effort), "composer.error.changeEffort"),
    settingsModel,
    settingsProvider,
    settingsReasoning,
  };

  return {
    modeControl: () => <ComposerModeControl scope={scope} />,
    modelControl: () => (
      <>
        <ComposerModelControl scope={scope} />
        <ConfirmDialog
          open={settings.fastModeConfirmationOpen()}
          tone="default"
          title={t("composer.fastMode.confirmTitle")}
          description={t("composer.fastMode.confirmDescription")}
          confirmLabel={t("composer.fastMode.confirm")}
          onConfirm={settings.confirmFastMode}
          onCancel={settings.cancelFastModeConfirmation}
        />
      </>
    ),
    startStrip: () => <StartStrip view={props} folderCalls={folderCalls} />,
    skills: installedSkills,
    skillsLoadFailed: installedSkillsLoadFailed,
    start,
  };
}
