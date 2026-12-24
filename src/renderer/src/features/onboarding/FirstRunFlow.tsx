import type { AppLogoVariant } from "@dani-dex/brand";
import type {
  AgentModelId,
  AgentProviderId,
  AppSetupState,
  CentralAuthUser,
  ClientAgentModelOption,
  DesktopPlatform,
} from "@dani-dex/contracts/ipc";
import { agentProviderDescriptor, PICKER_PROVIDERS } from "@dani-dex/contracts/ipc";
import { DEFAULT_STARTER_TEAM_ID } from "@dani-dex/contracts/team-templates";
import { Button, ErrorReference } from "@dani-dex/ui";
import { useText } from "@dani-dex/ui/text";
import { createEffect, createSignal, createStore, createUniqueId, For, Match, Show, Switch, untrack } from "solid-js";
import { desktopAnalytics } from "../../analytics";
import { ComputerUseSetup } from "../computer-use/ComputerUseSetup";
import { FirstRunChoice, FirstRunTeam } from "./FirstRunChoice";
import { FirstRunExistingServers, type FirstRunServer } from "./FirstRunExistingServers";
import { FirstRunLaunch } from "./FirstRunLaunch";
import { FirstRunPlanStep } from "./FirstRunPlanStep";
import { FIRST_RUN_SAVE_BUDGET_MS, settleWithin } from "./first-run-save-deadline";
import { firstRunTransition } from "./first-run-transition";
import { OnboardingComputerVisual } from "./OnboardingComputerVisual";
import { createOnboardingAvatarVariant, createOnboardingTeam, onboardingSessionSeed } from "./onboarding-avatars";
import type { OnboardingJourney } from "./onboarding-context";
import { onboardingPort } from "./onboarding-port";
import { FREE_PROVIDER } from "./onboarding-provider-rows";
import { createSetupProviders, type SetupProviderProps } from "./SetupProviderPicker";
import { createSetupNext } from "./setup-next";

export interface FirstRunFlowProps extends SetupProviderProps {
  state: AppSetupState;
  modelOptions: readonly ClientAgentModelOption[];
  platform: DesktopPlatform;
  account?: CentralAuthUser | null;
  onUpdateAccountName?: (name: string) => Promise<void>;
  onSave: (
    provider: AgentProviderId,
    model: AgentModelId | null,
    journey: OnboardingJourney,
    starterTeamId?: string | null,
    importMemory?: boolean,
  ) => Promise<void>;
  onAnalyticsChoice: (enabled: boolean, chosen: boolean) => void;
  onProviderStepShown?: () => void;
  logoVariant?: AppLogoVariant;
  existingServers?: readonly FirstRunServer[];
  onOpenServer?: (serverId: string, provider: AgentProviderId) => Promise<boolean>;
}

const FIRST_RUN_RUNTIMES: readonly AgentProviderId[] = ["opencode", "kilocode", "hermes"];

const TEAM_SIZE = 7;
const TERMS_URL = "https://dani.danlab.dev/terms";
const PRIVACY_URL = "https://dani.danlab.dev/privacy";

type FirstRunStep = "choose" | "plan" | "computer";
type FirstRunPath = "free" | "plan" | null;

interface FirstRunState {
  step: FirstRunStep;
  path: FirstRunPath;
  selectedTeamId: string;
  importMemory: boolean;
  saving: boolean;
  finishWhenReady: boolean;
  skipped: boolean;
  analytics: boolean;
  analyticsTouched: boolean;
  startNew: boolean;
  openingServer: string | null;
}

export function FirstRunFlow(props: FirstRunFlowProps) {
  const { t, errorMessage } = useText();
  const [state, setState] = createStore<FirstRunState>({
    step: "choose",
    path: null,
    selectedTeamId: DEFAULT_STARTER_TEAM_ID,
    importMemory: false,
    saving: false,
    finishWhenReady: false,
    skipped: false,
    analytics: false,
    analyticsTouched: false,
    startNew: false,
    openingServer: null,
  });
  void onboardingPort()
    .getAnalyticsDefault()
    .then(({ enabled }) =>
      setState((current) => {
        if (!current.analyticsTouched) current.analytics = enabled;
      }),
    )
    .catch(() => undefined);
  const [screenElement, setScreenElement] = createSignal<HTMLElement | undefined>();
  const providers = createSetupProviders(props, undefined, { includeFree: () => state.path !== "plan" });
  const next = createSetupNext(providers);
  const nextReasonId = createUniqueId();
  const computerAvatar = createOnboardingAvatarVariant(onboardingSessionSeed(), "computer");
  const team = createOnboardingTeam(onboardingSessionSeed(), TEAM_SIZE);
  let freeDownloadRequested = false;
  // Runtimes a first-run user needs before any model can answer: the free route's two engines and Dani's
  // own harness. A new user should never meet a download list or a "not installed" refusal for these.
  const warmRequested = new Set<AgentProviderId>();
  let freeStartRequested = false;

  const stepsFor = (path: FirstRunPath): FirstRunStep[] => (path === "plan" ? ["choose", "plan"] : ["choose"]);
  const steps = () => stepsFor(state.path);
  const stepNumber = () => steps().indexOf(state.step) + 1;
  const lastStep = () => stepNumber() === steps().length;
  const option = (provider: AgentProviderId | null) =>
    providers.options().find((candidate) => candidate.id === provider);
  const providerAvailable = (provider: AgentProviderId) =>
    props.agentStatus.providers?.some((status) => status.id === provider && status.state === "available") ?? false;
  const connectedProvider = () => {
    const starting = PICKER_PROVIDERS.find(
      (provider) =>
        (provider === "dani" || providerAvailable(provider)) &&
        props.modelOptions.some((model) => model.provider === provider),
    );
    return starting && starting !== "dani" ? agentProviderDescriptor(starting).displayName : undefined;
  };

  createEffect(
    () => state.step === "plan",
    (shown) => {
      if (shown) untrack(() => props.onProviderStepShown?.());
    },
  );

  createEffect(
    () => {
      // Lazy start: the free runtimes are a 619 MB download into the user profile. Only fetch
      // them once the user has actually chosen the free path; a person who never picks a free
      // model, or never finishes onboarding, must not pay for it.
      const free = state.path === "free" ? option(FREE_PROVIDER) : undefined;
      return free?.state === "not-installed" && free.runtimeStatus?.phase === "not-downloaded";
    },
    (missing) => {
      if (!missing || freeDownloadRequested) return;
      freeDownloadRequested = true;
      untrack(() => void Promise.resolve(props.onDownloadProvider?.(FREE_PROVIDER)).catch(() => undefined));
    },
  );

  // A runtime with no status at all is missing, not ready: the Dani runtime reports nothing until something
  // asks for it, and reading that silence as "ready" is why the one install that mattered was never started.
  const runtimeMissing = (id: AgentProviderId) => {
    const phase = option(id)?.runtimeStatus?.phase ?? props.providerRuntimeStatuses?.[id]?.phase;
    return phase === undefined || phase === "not-downloaded";
  };

  createEffect(
    () => FIRST_RUN_RUNTIMES.map((id) => [id, runtimeMissing(id)] as const),
    (missing) => {
      for (const [id, absent] of missing) {
        // A failed install is not retried in a loop here: the row keeps its own error and its own Retry.
        if (!absent || warmRequested.has(id)) continue;
        warmRequested.add(id);
        untrack(() => void Promise.resolve(props.onDownloadProvider?.(id)).catch(() => undefined));
      }
    },
  );

  createEffect(
    () => {
      const free = state.path === "free" ? option(FREE_PROVIDER) : undefined;
      return Boolean(
        free &&
          !props.refreshingProviders &&
          (free.runtimeStatus?.phase ?? "ready") === "ready" &&
          free.state !== "available" &&
          free.connectionState !== "connecting",
      );
    },
    (startable) => {
      if (!startable || freeStartRequested) return;
      freeStartRequested = true;
      untrack(() => void providers.connectProvider(FREE_PROVIDER).then(stopWaitUnlessSent));
    },
  );

  createEffect(
    () => ({
      waiting: state.finishWhenReady,
      ready: providers.selectedProviderConnected(),
      failed:
        option(providers.selectedProvider())?.runtimeStatus?.phase === "download-error" ||
        option(providers.selectedProvider())?.state === "error",
    }),
    ({ waiting, ready, failed }) => {
      if (!waiting) return;
      if (ready) untrack(() => void finish());
      else if (failed)
        setState((current) => {
          current.finishWhenReady = false;
        });
    },
  );

  const existingShown = () =>
    state.step === "choose" &&
    !state.startNew &&
    state.path === null &&
    !state.analyticsTouched &&
    (props.existingServers?.length ?? 0) > 0;
  const shownStep = () => (existingShown() ? "existing" : state.step);

  function trackStep(
    action: "viewed" | "next" | "back" | "skipped",
    path: FirstRunPath | "existing" = state.path,
  ): void {
    desktopAnalytics.track("onboarding_step", { step: shownStep(), action, ...(path ? { path } : {}) });
  }
  createEffect(shownStep, () => untrack(() => trackStep("viewed")));

  function moveTo(step: FirstRunStep): void {
    providers.clearErrors();
    void firstRunTransition("step", () => {
      setState((current) => {
        current.step = step;
      });
    });
  }

  function startFree(): void {
    const fromPlan = state.step === "plan";
    if (!fromPlan) props.onAnalyticsChoice(state.analytics, state.analyticsTouched);
    trackStep(fromPlan ? "skipped" : "next", "free");
    providers.chooseProvider(FREE_PROVIDER);
    setState((current) => {
      current.path = "free";
      if (fromPlan) current.skipped = true;
    });
    retryFree();
    const following = stepsFor("free")[1];
    if (following) {
      moveTo(following);
      return;
    }
    if (state.step !== "choose") moveTo("choose");
    void finish(FREE_PROVIDER, "free");
  }

  function usePlan(): void {
    if (providers.selectedProvider() === FREE_PROVIDER && !providers.customSelected()) providers.clearChoice();
    props.onAnalyticsChoice(state.analytics, state.analyticsTouched);
    trackStep("next", "plan");
    setState((current) => {
      current.path = "plan";
    });
    moveTo("plan");
  }

  function nextStep(): void {
    const following = steps()[stepNumber()];
    if (following && state.step === "plan" && !providers.selectedProviderConnected()) {
      next.connectSelected();
      return;
    }
    trackStep("next");
    if (following) moveTo(following);
    else openWhenReady();
  }

  function openWhenReady(): void {
    if (providers.selectedProviderConnected()) {
      void finish();
      return;
    }
    if (state.path !== "free") {
      next.connectSelected();
      return;
    }
    retryFree();
    setState((current) => {
      current.finishWhenReady = true;
    });
  }

  function retryFree(): void {
    const free = option(FREE_PROVIDER);
    const phase = free?.runtimeStatus?.phase;
    if (phase === "not-downloaded" || phase === "download-error") {
      freeDownloadRequested = true;
      void providers.downloadProvider(FREE_PROVIDER).then(stopWaitUnlessSent);
      return;
    }
    if (free?.state === "error") {
      freeStartRequested = true;
      void providers.connectProvider(FREE_PROVIDER).then(stopWaitUnlessSent);
    }
  }

  function stopWaitUnlessSent(sent: boolean): void {
    if (sent) return;
    setState((current) => {
      current.finishWhenReady = false;
    });
  }

  async function openServer(server: FirstRunServer): Promise<void> {
    if (state.openingServer !== null || !props.onOpenServer) return;
    props.onAnalyticsChoice(state.analytics, state.analyticsTouched);
    trackStep("next", "existing");
    setState((current) => {
      current.openingServer = server.id;
    });
    providers.setError("");
    const failed = t("onboarding.existing.openFailed", { name: server.name });
    try {
      if (await props.onOpenServer(server.id, FREE_PROVIDER)) return;
      providers.setError(failed);
    } catch (cause) {
      providers.setError(errorMessage(cause, failed), cause);
    }
    setState((current) => {
      current.openingServer = null;
    });
  }

  function startNew(): void {
    trackStep("skipped");
    providers.clearErrors();
    void firstRunTransition("step", () => {
      setState((current) => {
        current.startNew = true;
      });
    });
  }

  function previousStep(): void {
    const previous = steps()[stepNumber() - 2];
    if (!previous) return;
    trackStep("back");
    moveTo(previous);
  }

  async function finish(providerOverride?: AgentProviderId | null, pathOverride?: FirstRunPath): Promise<void> {
    const path = pathOverride ?? state.path;
    const provider = providerOverride ?? providers.selectedProvider() ?? (path === "free" ? FREE_PROVIDER : null);
    if (!provider || (path !== "free" && !providers.selectedProviderConnected()) || state.saving) return;
    setState((current) => {
      current.saving = true;
      current.finishWhenReady = false;
    });
    providers.setError("");
    const outcome = await settleWithin(
      () =>
        props.onSave(
          provider,
          providers.customSelected() ? providers.customModel() : null,
          {
            ...(path ? { path } : {}),
            skipped: state.skipped,
          },
          state.selectedTeamId,
          state.importMemory,
        ),
      FIRST_RUN_SAVE_BUDGET_MS,
    );
    if (outcome.status === "settled") return;
    providers.setError(
      outcome.status === "failed"
        ? errorMessage(outcome.cause, t("onboarding.error.finish"))
        : t("onboarding.error.finish"),
      outcome.status === "failed" ? outcome.cause : new Error("First-run setup did not finish in time."),
    );
    setState((current) => {
      current.saving = false;
    });
  }

  const busy = () => state.saving || state.finishWhenReady;
  const [launchShown, setLaunchShown] = createSignal(false);
  createEffect(
    () => ({ waiting: busy(), shown: launchShown() }),
    ({ waiting, shown }) => {
      if (waiting === shown) return;
      void firstRunTransition("open", () => {
        setLaunchShown(waiting);
      });
    },
  );
  const stepsShown = () => !launchShown();
  const freeStatus = () => (state.path === "free" ? option(FREE_PROVIDER)?.runtimeStatus : undefined);
  const logoVariant = () => props.logoVariant ?? "production";
  const freeDownloading = () => freeStatus()?.phase === "downloading";
  const freeProgress = () => freeStatus()?.progress ?? null;
  const startWithoutPlanLabel = () => {
    const provider = connectedProvider();
    return provider ? t("onboarding.choice.startConnected", { provider }) : t("onboarding.choice.startFreeInstead");
  };
  const mainLabel = () => {
    if (lastStep()) return t("onboarding.action.open");
    if (state.step === "plan" && !providers.selectedProviderConnected()) {
      const phase = option(providers.selectedProvider())?.runtimeStatus?.phase;
      return phase === "not-downloaded" || phase === "download-error"
        ? t("common.download")
        : t("onboarding.action.connect");
    }
    return t("onboarding.action.next");
  };
  const blockedReason = () => {
    if (state.step === "choose" ? state.path !== "free" || !lastStep() : state.path === "free" && !lastStep()) {
      return "";
    }
    return next.blockedReason();
  };

  return (
    <main
      class="onboarding-screen first-run-screen"
      data-step={state.step}
      ref={(element) => setScreenElement(element)}
    >
      <Show
        when={stepsShown()}
        fallback={
          <FirstRunLaunch
            team={team}
            variant={logoVariant()}
            downloading={freeDownloading()}
            progress={freeProgress()}
          />
        }
      >
        <div class="onboarding-shell">
          <Show when={state.step !== "choose"}>
            <nav
              class="onboarding-progress"
              aria-label={t("onboarding.progress", { step: stepNumber(), total: steps().length })}
            >
              <For each={steps()}>
                {(_item, index) => (
                  <span
                    class={index() + 1 === stepNumber() ? "is-active" : index() + 1 < stepNumber() ? "is-complete" : ""}
                  />
                )}
              </For>
            </nav>
          </Show>

          <div class="onboarding-step" data-step={shownStep()}>
            <Switch>
              <Match when={state.step === "choose"}>
                <section class="first-run-choice" aria-labelledby="onboarding-title">
                  <FirstRunTeam team={team} />
                  <Show
                    when={existingShown()}
                    fallback={
                      <FirstRunChoice
                        team={team}
                        account={props.account}
                        onUpdateAccountName={props.onUpdateAccountName}
                        connectedProvider={connectedProvider()}
                        selectedTeamId={state.selectedTeamId}
                        onSelectTeam={(teamId) =>
                          setState((current) => {
                            current.selectedTeamId = teamId;
                          })
                        }
                        importMemory={state.importMemory}
                        onImportMemoryChange={(wanted) =>
                          setState((current) => {
                            current.importMemory = wanted;
                          })
                        }
                        disabled={busy()}
                        loading={busy()}
                        reason={blockedReason()}
                        onStartFree={startFree}
                        onUsePlan={usePlan}
                        analytics={state.analytics}
                        onAnalyticsChange={(enabled) =>
                          setState((current) => {
                            current.analytics = enabled;
                            current.analyticsTouched = true;
                          })
                        }
                        onOpenTerms={() => void onboardingPort().openUrl(TERMS_URL)}
                        onOpenPrivacy={() => void onboardingPort().openUrl(PRIVACY_URL)}
                      />
                    }
                  >
                    <FirstRunExistingServers
                      servers={props.existingServers ?? []}
                      opening={state.openingServer}
                      disabled={busy()}
                      onOpen={(server) => void openServer(server)}
                      onStartNew={startNew}
                      onOpenTerms={() => void onboardingPort().openUrl(TERMS_URL)}
                      onOpenPrivacy={() => void onboardingPort().openUrl(PRIVACY_URL)}
                    />
                  </Show>
                </section>
              </Match>

              <Match when={state.step === "plan"}>
                <FirstRunPlanStep providers={providers} disabled={busy()} menuMount={screenElement()} />
              </Match>

              <Match when={state.step === "computer"}>
                <section class="onboarding-panel onboarding-panel-computer" aria-labelledby="onboarding-title">
                  <h1 id="onboarding-title">{t("onboarding.computer.title")}</h1>
                  <OnboardingComputerVisual avatar={computerAvatar} />
                  <ComputerUseSetup variant="compact" />
                </section>
              </Match>
            </Switch>
          </div>

          <Show when={providers.error()}>
            <p class="onboarding-error" role="alert">
              {providers.error()}
              <ErrorReference reference={providers.errorReference()} />
            </p>
          </Show>

          <Show when={state.step !== "choose"}>
            <div class="onboarding-actions">
              <Button type="button" variant="outline" class="onboarding-back" disabled={busy()} onClick={previousStep}>
                {t("common.back")}
              </Button>
              <Button
                type="button"
                variant="default"
                class="onboarding-next"
                aria-describedby={blockedReason() ? nextReasonId : undefined}
                loading={busy()}
                loadingLabel={t("onboarding.opening")}
                onClick={nextStep}
              >
                {mainLabel()}
              </Button>
              <Show when={blockedReason()}>
                {(reason) => (
                  <p class="onboarding-next-reason" id={nextReasonId}>
                    {reason()}
                  </p>
                )}
              </Show>
              <Show when={state.step === "plan"}>
                <Button type="button" variant="ghost" disabled={busy()} onClick={startFree}>
                  {startWithoutPlanLabel()}
                </Button>
              </Show>
            </div>
          </Show>
        </div>
      </Show>
    </main>
  );
}
