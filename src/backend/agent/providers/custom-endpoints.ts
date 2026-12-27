import type {
  AgentModelChoice,
  AgentModelOption,
  AgentReasoningEffort,
  AgentSummary,
  UpdateAgentInput,
} from "@dani-dex/contracts/ipc";
import {
  CUSTOM_AGENT_DEFAULT_MODEL,
  CUSTOM_PROVIDER_HARNESSES,
  type CustomProviderHarness,
  customAgentIdOfModel,
  DEFAULT_CUSTOM_PROVIDER_HARNESS,
  defaultProviderModel,
  isCustomProviderHarness,
  isReasoningEffort,
  PICKER_PROVIDERS,
  savedCustomModelId,
} from "@dani-dex/contracts/ipc";
import { sourceText } from "@dani-dex/i18n/source";
import { Effect, Exit, Schema, Semaphore } from "effect";
import { causeHelpers } from "../../effect-boundary";
import type { AgentProvider } from "../../providers/agent-client";
import { type AgentStore, DEFAULT_AGENT_PROVIDER } from "../../stores/agent-store";
import type { MailboxStore } from "../../stores/mailbox-store";
import type { ConversationRuntime } from "../conversation/conversation-runtime";
import { providerForAgent } from "../conversation/thread-items";
import { keepsAgentOnItsEndpoint } from "./custom-endpoint-guard";
import { endpointOfAgentModel } from "./default-model";
import { type ProviderPreference, startingModel } from "./model-choice";
import { newestOfFamily } from "./provider-models";
import type { ProviderRuntime } from "./provider-runtime";

export interface CustomEndpointsHooks {
  applyAgentUpdate(input: UpdateAgentInput): Effect.Effect<AgentSummary, EndpointChangeFailed>;
  queueAgentUpdate(input: UpdateAgentInput): Effect.Effect<AgentSummary, EndpointChangeFailed>;
  endpointHarness(endpointId: string): CustomProviderHarness | null;
  savedEndpoints(): ReadonlyMap<string, SavedEndpoint>;
  modelsChanged(): void;
  stopProfileClients(): Effect.Effect<void>;
  emitError(code: string, error: unknown, agentId?: string): void;
  removedModelBackup(agent: AgentSummary): UpdateAgentInput | null;
  noteModelRemoved(agent: AgentSummary, removed: AgentModelChoice): void;
  providerAvailable(provider: AgentProvider): boolean;
  preference(): ProviderPreference;
}

export interface SavedEndpoint {
  readonly harness: CustomProviderHarness;
  readonly modelIds: readonly string[];
}

function choiceKey(provider: string, model: string): string {
  return `${provider}\u0000${model}`;
}

function savesModel(saved: readonly string[], id: string): boolean {
  if (saved.includes(id)) return true;
  const separator = id.lastIndexOf("/");
  return separator > 0 && isReasoningEffort(id.slice(separator + 1)) && saved.includes(id.slice(0, separator));
}

export interface CustomEndpointsOptions {
  store: AgentStore;
  mailbox: MailboxStore;
  conversation: ConversationRuntime;
  providers: ProviderRuntime;
  hooks: CustomEndpointsHooks;
}

/**
 * The models an added endpoint offers that the picker must not show.
 *
 * An endpoint that records no model ids of its own shows everything it lists: that is the shape of an endpoint added
 * from discovery, and hiding its models left a local server showing none of the models it had just been found with.
 * Only an endpoint that saved a chosen set hides the models outside that set, and never one that is in use.
 */
export function hiddenEndpointModels(
  listed: readonly AgentModelOption[],
  endpoints: ReadonlyMap<string, SavedEndpoint>,
  inUse: () => ReadonlySet<string>,
): ReadonlySet<AgentModelOption> {
  const hidden = new Set<AgentModelOption>();
  let used: ReadonlySet<string> | undefined;
  for (const option of listed) {
    if (!isCustomProviderHarness(option.provider)) continue;
    const separator = option.id.indexOf("/");
    if (separator <= 0) continue;
    const endpointId = option.id.slice(0, separator);
    const endpoint = endpoints.get(endpointId);
    if (endpoint?.harness !== option.provider) continue;
    if (endpoint.modelIds.length === 0) continue;
    if (savesModel(listedModelIds(endpointId, endpoint.harness, endpoint.modelIds), option.id)) continue;
    used ??= inUse();
    if (!used.has(choiceKey(option.provider, option.id))) hidden.add(option);
  }
  return hidden;
}

export class CustomEndpoints {
  readonly #store: AgentStore;
  readonly #mailbox: MailboxStore;
  readonly #conversation: ConversationRuntime;
  readonly #providers: ProviderRuntime;
  readonly #hooks: CustomEndpointsHooks;
  readonly #released = new Map<CustomProviderHarness, Map<string, number>>();
  #revision = 0;
  #committedRevision = 0;
  readonly #chain = Semaphore.makeUnsafe(1);
  readonly #pendingMoves = new Map<string, { endpointId: string; harness: CustomProviderHarness }>();
  readonly #unlistedAtLastStart = new Map<string, string>();

  constructor(options: CustomEndpointsOptions) {
    this.#store = options.store;
    this.#mailbox = options.mailbox;
    this.#conversation = options.conversation;
    this.#providers = options.providers;
    this.#hooks = options.hooks;
  }

  available(): AgentModelOption[] {
    const listed = this.#providers.listModels();
    const saved = this.#savedEndpointOptions(listed);
    const base = saved.length === 0 ? listed : [...listed, ...saved];
    const added = this.#addedEndpointModels(listed);
    if (added.size === 0 && CUSTOM_PROVIDER_HARNESSES.every((harness) => this.#bucket(harness).size === 0)) return base;
    const kept = base.filter(
      (option) => saved.includes(option) || (!added.has(option) && this.serves(option.id, option.provider)),
    );
    return kept;
  }

  // A saved endpoint is the person's own statement of which models they configured. Its harness may list
  // none of them - a route that answers /v1/models is not the same thing as a harness that enumerates it -
  // and while the picker only ever subtracted endpoint models, an endpoint whose harness was silent
  // vanished from the picker and its agents looked unlisted to every later pass. Add them back from the
  // saved config, deduped against whatever the harness did list.
  #savedEndpointOptions(listed: readonly AgentModelOption[]): AgentModelOption[] {
    const endpoints = this.#hooks.savedEndpoints();
    if (endpoints.size === 0) return [];
    const present = new Set(listed.map((option) => choiceKey(option.provider, option.id)));
    const added: AgentModelOption[] = [];
    for (const [endpointId, endpoint] of endpoints) {
      const harness = endpoint.harness ?? DEFAULT_CUSTOM_PROVIDER_HARNESS;
      const template = listed.find((option) => option.provider === harness);
      for (const modelId of endpoint.modelIds) {
        const id = savedCustomModelId(endpointId, harness, modelId);
        const key = choiceKey(harness, id);
        if (present.has(key)) continue;
        present.add(key);
        added.push({
          provider: harness,
          id,
          name: modelId,
          description: `${endpointId} saved endpoint`,
          defaultReasoningEffort: template?.defaultReasoningEffort ?? "medium",
          supportedReasoningEfforts: template ? [...template.supportedReasoningEfforts] : ["medium"],
        });
      }
    }
    return added;
  }

  #addedEndpointModels(listed: readonly AgentModelOption[]): ReadonlySet<AgentModelOption> {
    const endpoints = this.#hooks.savedEndpoints();
    if (endpoints.size === 0) return new Set();
    return hiddenEndpointModels(listed, endpoints, () => this.#modelsInUse());
  }

  #modelsInUse(): ReadonlySet<string> {
    const keys = new Set<string>();
    const preference = this.#hooks.preference();
    if (preference.model !== null) keys.add(choiceKey(preference.provider, preference.model));
    for (const agent of this.#store.list()) {
      keys.add(choiceKey(providerForAgent(agent), agent.model));
      for (const choice of [agent.usageLimitReturn, agent.pendingRuntime, ...(agent.backupModels?.order ?? [])])
        if (choice) keys.add(choiceKey(choice.provider, choice.model));
    }
    return keys;
  }

  serves(modelId: string, provider: AgentProvider): boolean {
    return this.#releasedAt(modelId, provider) === null;
  }

  servesClient(modelId: string, provider: AgentProvider, configRevision: number | null): boolean {
    const releasedAt = this.#releasedAt(modelId, provider);
    if (releasedAt === null) return true;
    if (this.#hooks.endpointHarness(modelId.slice(0, modelId.indexOf("/"))) !== provider) return false;
    return (configRevision ?? this.#committedRevision) >= releasedAt;
  }

  #releasedAt(modelId: string, provider: AgentProvider): number | null {
    if (!isCustomProviderHarness(provider)) return null;
    const separator = modelId.indexOf("/");
    if (separator <= 0) return null;
    return this.#bucket(provider).get(modelId.slice(0, separator)) ?? null;
  }

  pending(harness: CustomProviderHarness): boolean {
    for (const providerId of this.#bucket(harness).keys()) {
      if (this.#hooks.endpointHarness(providerId) === harness) return true;
    }
    return false;
  }

  waits(harness: CustomProviderHarness, providerId: string): boolean {
    return this.#bucket(harness).has(providerId);
  }

  committedRevision(): number {
    return this.#committedRevision;
  }

  #bucket(harness: CustomProviderHarness): Map<string, number> {
    let bucket = this.#released.get(harness);
    if (!bucket) {
      bucket = new Map<string, number>();
      this.#released.set(harness, bucket);
    }
    return bucket;
  }

  #release(providerId: string, harness: CustomProviderHarness): Map<CustomProviderHarness, number | undefined> {
    this.#revision += 1;
    const previous = new Map<CustomProviderHarness, number | undefined>();
    for (const target of CUSTOM_PROVIDER_HARNESSES) previous.set(target, this.#bucket(target).get(providerId));
    const saved = this.#hooks.endpointHarness(providerId) ?? harness;
    for (const target of new Set([harness, saved])) this.#bucket(target).set(providerId, this.#revision);
    return previous;
  }

  #restore(providerId: string, previous: Map<CustomProviderHarness, number | undefined>): void {
    for (const harness of CUSTOM_PROVIDER_HARNESSES) {
      const revision = previous.get(harness);
      if (revision !== undefined) this.#bucket(harness).set(providerId, revision);
      else this.#bucket(harness).delete(providerId);
    }
  }

  runExclusive<T, E>(run: () => Effect.Effect<T, E>): Effect.Effect<T, E> {
    return this.#chain.withPermit(Effect.suspend(run));
  }

  readonly save = Effect.fn("CustomEndpoints.save")(function* <T>(
    this: CustomEndpoints,
    providerId: string,
    harness: CustomProviderHarness,
    persist: () => Effect.Effect<T, EndpointChangeFailed>,
  ) {
    return yield* this.#chain.withPermit(
      Effect.gen({ self: this }, function* () {
        const previous = this.#release(providerId, harness);
        const revision = this.#revision;
        this.#hooks.modelsChanged();
        yield* this.#hooks.stopProfileClients();
        const result = yield* Effect.exit(
          Effect.gen({ self: this }, function* () {
            const persisted = yield* Effect.suspend(persist);
            this.#committedRevision = revision;
            return persisted;
          }),
        );
        if (Exit.isSuccess(result)) return result.value;
        this.#restore(providerId, previous);
        this.#hooks.modelsChanged();
        return yield* Effect.failCause(result.cause);
      }),
    );
  }, Effect.uninterruptible);

  readonly update = Effect.fn("CustomEndpoints.update")(function* <T>(
    this: CustomEndpoints,
    providerId: string,
    harness: CustomProviderHarness,
    removedModelIds: readonly string[],
    persist: () => Effect.Effect<T, EndpointChangeFailed>,
  ) {
    return yield* this.#chain.withPermit(
      Effect.gen({ self: this }, function* () {
        yield* this.#moveOffRemovedModels(providerId, new Set(removedModelIds));
        const from = this.#hooks.endpointHarness(providerId);
        const previous = this.#release(providerId, harness);
        const revision = this.#revision;
        this.#hooks.modelsChanged();
        yield* this.#hooks.stopProfileClients();
        const result = yield* Effect.exit(
          Effect.gen({ self: this }, function* () {
            const persisted = yield* Effect.suspend(persist);
            this.#committedRevision = revision;
            return persisted;
          }),
        );
        if (Exit.isSuccess(result)) {
          if (from !== null && from !== harness) this.#recordMoves(providerId, from, harness);
          return result.value;
        }
        this.#restore(providerId, previous);
        this.#hooks.modelsChanged();
        return yield* Effect.failCause(result.cause);
      }),
    );
  }, Effect.uninterruptible);

  #recordMoves(endpointId: string, from: CustomProviderHarness, harness: CustomProviderHarness): void {
    for (const agent of this.#store.list()) {
      if (providerForAgent(agent) === from && endpointOfModel(agent.model) === endpointId) {
        this.#pendingMoves.set(agent.id, { endpointId, harness });
      }
    }
  }

  readonly #moveOffRemovedModels = Effect.fn("CustomEndpoints.moveOffRemovedModels")(function* (
    this: CustomEndpoints,
    providerId: string,
    removed: ReadonlySet<string>,
  ) {
    if (removed.size === 0) return;
    const prefix = `${providerId}/`;
    const removedIds = new Set(
      CUSTOM_PROVIDER_HARNESSES.flatMap((harness) => listedModelIds(providerId, harness, [...removed])),
    );
    const remaining = this.available().filter((option) => !removedIds.has(option.id));
    for (const harness of CUSTOM_PROVIDER_HARNESSES) {
      const affected = this.#store
        .list()
        .filter((agent) => providerForAgent(agent) === harness && removedIds.has(agent.model));
      if (affected.length === 0) continue;
      const fallback =
        remaining.find((option) => option.provider === harness && option.id.startsWith(prefix)) ??
        this.#harnessFallback(harness, remaining);
      if (!fallback) continue;
      yield* this.#moveAgents(affected, harness, fallback);
    }
  }, Effect.uninterruptible);

  #harnessFallback(harness: CustomProviderHarness, remaining: AgentModelOption[]): AgentModelOption | null {
    return (
      startingModel(harness, remaining, this.#hooks.preference()) ??
      (this.#hooks.providerAvailable(DEFAULT_AGENT_PROVIDER)
        ? startingModel(DEFAULT_AGENT_PROVIDER, remaining, this.#hooks.preference())
        : null)
    );
  }

  readonly #moveAgents = Effect.fn("CustomEndpoints.moveAgents")(function* (
    this: CustomEndpoints,
    affected: readonly AgentSummary[],
    harness: CustomProviderHarness,
    fallback: AgentModelOption,
  ) {
    if (fallback.provider !== harness && affected.some((agent) => this.#hasWorkInFlight(agent))) {
      return yield* new EndpointChangeFailed({ cause: new Error(sourceText("error.provider.endpointRemoveBusy")) });
    }
    for (const agent of affected) {
      yield* this.#hooks
        .applyAgentUpdate({
          agentId: agent.id,
          provider: fallback.provider,
          model: fallback.id,
          reasoningEffort: fallback.defaultReasoningEffort,
        })
        .pipe(toEndpointChangeFailed);
    }
  }, Effect.uninterruptible);

  readonly remove = Effect.fn("CustomEndpoints.remove")(function* <T>(
    this: CustomEndpoints,
    providerId: string,
    persist: () => Effect.Effect<T, EndpointChangeFailed>,
  ) {
    return yield* this.#chain.withPermit(
      Effect.gen({ self: this }, function* () {
        const previous = this.#release(
          providerId,
          this.#hooks.endpointHarness(providerId) ?? DEFAULT_CUSTOM_PROVIDER_HARNESS,
        );
        const revision = this.#revision;
        this.#hooks.modelsChanged();
        yield* this.#hooks.stopProfileClients();
        const result = yield* Effect.exit(
          Effect.gen({ self: this }, function* () {
            yield* this.#releaseModels(providerId);
            const persisted = yield* Effect.suspend(persist);
            this.#committedRevision = revision;
            return persisted;
          }),
        );
        if (Exit.isSuccess(result)) return result.value;
        this.#restore(providerId, previous);
        this.#hooks.modelsChanged();
        return yield* Effect.failCause(result.cause);
      }),
    );
  }, Effect.uninterruptible);

  readonly saveCustomAgent = Effect.fn("CustomEndpoints.saveCustomAgent")(function* <T>(
    this: CustomEndpoints,
    persist: () => Effect.Effect<T, EndpointChangeFailed>,
  ) {
    return yield* this.#chain.withPermit(
      Effect.gen({ self: this }, function* () {
        yield* this.#hooks.stopProfileClients();
        return yield* Effect.suspend(persist);
      }),
    );
  }, Effect.uninterruptible);

  readonly removeCustomAgent = Effect.fn("CustomEndpoints.removeCustomAgent")(function* <T>(
    this: CustomEndpoints,
    customAgentId: string,
    persist: () => Effect.Effect<T, EndpointChangeFailed>,
  ) {
    return yield* this.#chain.withPermit(
      Effect.gen({ self: this }, function* () {
        yield* this.#hooks.stopProfileClients();
        const affected = this.#store
          .list()
          .filter((agent) => providerForAgent(agent) === "acp" && customAgentIdOfModel(agent.model) === customAgentId);
        const fallback = affected.length > 0 ? this.#builtInFallback() : null;
        if (fallback) {
          if (affected.some((agent) => this.#hasWorkInFlight(agent))) {
            return yield* new EndpointChangeFailed({
              cause: new Error(sourceText("error.provider.customAgentRemoveBusy")),
            });
          }
          for (const agent of affected) {
            yield* this.#hooks
              .applyAgentUpdate({
                agentId: agent.id,
                provider: fallback.provider,
                model: fallback.id,
                reasoningEffort: fallback.defaultReasoningEffort,
              })
              .pipe(toEndpointChangeFailed);
          }
        }
        return yield* Effect.suspend(persist);
      }),
    );
  }, Effect.uninterruptible);

  #builtInFallback(): AgentModelOption | null {
    const remaining = this.available();
    const preference = this.#hooks.preference();
    const providers = [preference.provider, ...PICKER_PROVIDERS.filter((provider) => provider !== preference.provider)];
    for (const provider of providers) {
      if (provider === "acp" || !this.#hooks.providerAvailable(provider)) continue;
      const model = startingModel(provider, remaining, preference);
      if (model) return model;
    }
    return null;
  }

  clearReleased(harness: CustomProviderHarness, configRevision: number): void {
    let changed = false;
    const released = this.#bucket(harness);
    for (const [providerId, revision] of released) {
      if (revision > configRevision) continue;
      released.delete(providerId);
      changed = true;
    }
    if (changed) this.#hooks.modelsChanged();
  }

  readonly moveAgentsToHarness = Effect.fn("CustomEndpoints.moveAgentsToHarness")(function* (
    this: CustomEndpoints,
    harness: CustomProviderHarness,
  ) {
    const models = this.available().filter((model) => model.provider === harness);
    for (const agent of this.#waitingFor(harness)) {
      const moved = this.#modelOnHarness(agent, harness);
      const target = models.find((model) => model.id === moved);
      if (!target) continue;
      this.#pendingMoves.delete(agent.id);
      yield* this.#hooks
        .queueAgentUpdate({
          agentId: agent.id,
          provider: harness,
          model: target.id,
          reasoningEffort: target.defaultReasoningEffort,
        })
        .pipe(
          Effect.catch((failure) =>
            Effect.sync(() => this.#hooks.emitError("agent_model_fallback_failed", failure.cause, agent.id)),
          ),
        );
    }
  }, Effect.uninterruptible).bind(this);

  abandonMovesTo(harness: CustomProviderHarness): Effect.Effect<void> {
    return this.runExclusive(() =>
      Effect.gen({ self: this }, function* () {
        const dropped = new Map<AgentProvider, Set<string>>();
        for (const agent of this.#waitingFor(harness)) {
          this.#pendingMoves.delete(agent.id);
          const provider = providerForAgent(agent);
          dropped.set(provider, (dropped.get(provider) ?? new Set()).add(agent.id));
        }
        for (const [provider, agentIds] of dropped) yield* this.moveAgentsOffUnlistedModels(provider, agentIds);
      }),
    );
  }

  waitsForHarness(harness: CustomProviderHarness): boolean {
    return this.#waitingFor(harness).length > 0;
  }

  #modelOnHarness(agent: AgentSummary, harness: CustomProviderHarness): string {
    const from = providerForAgent(agent);
    const endpointId = endpointOfModel(agent.model);
    const endpoint = endpointId ? this.#hooks.savedEndpoints().get(endpointId) : undefined;
    if (!endpointId || !endpoint || !isCustomProviderHarness(from)) return agent.model;
    const id = endpoint.modelIds.find((modelId) => savedCustomModelId(endpointId, from, modelId) === agent.model);
    return id === undefined ? agent.model : savedCustomModelId(endpointId, harness, id);
  }

  #waitingFor(harness: CustomProviderHarness): AgentSummary[] {
    return this.#store.list().filter((agent) => {
      const move = this.#pendingMove(agent);
      return move !== null && move.harness === harness;
    });
  }

  #pendingMove(agent: AgentSummary): { endpointId: string; harness: CustomProviderHarness } | null {
    const move = this.#pendingMoves.get(agent.id);
    if (!move) return null;
    const applies =
      providerForAgent(agent) !== move.harness &&
      endpointOfModel(agent.model) === move.endpointId &&
      this.#hooks.endpointHarness(move.endpointId) === move.harness;
    if (applies) return move;
    this.#pendingMoves.delete(agent.id);
    return null;
  }

  readonly #releaseModels = Effect.fn("CustomEndpoints.releaseModels")(function* (
    this: CustomEndpoints,
    removedId: string,
  ) {
    const remaining = this.available();
    for (const harness of CUSTOM_PROVIDER_HARNESSES) {
      const affected = this.#store
        .list()
        .filter(
          (agent) =>
            providerForAgent(agent) === harness &&
            (!this.serves(agent.model, harness) || this.#pendingMove(agent)?.endpointId === removedId),
        );
      if (affected.length === 0) continue;
      const fallback = this.#harnessFallback(harness, remaining);
      if (!fallback) continue;
      yield* this.#moveAgents(affected, harness, fallback);
    }
  }, Effect.uninterruptible);

  hasAgentsOffList(provider: AgentProvider): boolean {
    const models = this.available().filter((model) => model.provider === provider);
    return models.length > 0 && this.#agentsOffList(provider, models).length > 0;
  }

  #agentsOffList(
    provider: AgentProvider,
    models: readonly AgentModelOption[],
    agentIds?: ReadonlySet<string>,
  ): AgentSummary[] {
    return this.#store.list().filter((agent) => {
      if (providerForAgent(agent) !== provider || (agentIds !== undefined && !agentIds.has(agent.id))) return false;
      // A pass that runs before a custom endpoint has listed its models makes that endpoint's model look unlisted,
      // and moving the agent then drops its saved selection for good. An endpoint's own change names its agents,
      // so it is still free to move them.
      if (keepsAgentOnItsEndpoint(agent, (id) => this.#hooks.endpointHarness(id))) return false;
      const listed = this.#agentModels(provider, agent, models);
      const off = listed !== null && !listed.some((model) => model.id === agent.model);
      return off && this.#pendingMove(agent) === null;
    });
  }

  #agentModels(
    provider: AgentProvider,
    agent: AgentSummary,
    models: readonly AgentModelOption[],
  ): readonly AgentModelOption[] | null {
    if (!this.#providers.hasProviderAccount(provider, agent.providerAccountId ?? "")) return models;
    const own = this.#providers.listedAccountModels(provider, agent.providerAccountId);
    if (!own?.length) return null;
    return [...models, ...own.filter((model) => !models.some((listed) => listed.id === model.id))];
  }

  moveAccountAgentsOffUnlistedModels(provider: AgentProvider, accountId: string): Effect.Effect<void> {
    return this.runExclusive(() =>
      Effect.suspend(() => {
        const agentIds = new Set(
          this.#store
            .list()
            .filter((agent) => providerForAgent(agent) === provider && agent.providerAccountId === accountId)
            .map((agent) => agent.id),
        );
        return agentIds.size ? this.moveAgentsOffUnlistedModels(provider, agentIds) : Effect.void;
      }),
    );
  }

  moveAgentsOffModelsUnlistedTwice(provider: AgentProvider): Effect.Effect<void> {
    return Effect.suspend(() => {
      const models = this.available().filter((model) => model.provider === provider);
      if (models.length === 0) return Effect.void;
      const unlisted = new Map(this.#agentsOffList(provider, models).map((agent) => [agent.id, agent.model]));
      const twice = new Set<string>();
      for (const agent of this.#store.list()) {
        if (providerForAgent(agent) !== provider) continue;
        const model = unlisted.get(agent.id);
        if (model === undefined) this.#unlistedAtLastStart.delete(agent.id);
        else if (this.#unlistedAtLastStart.get(agent.id) === model) twice.add(agent.id);
        else this.#unlistedAtLastStart.set(agent.id, model);
      }
      return twice.size ? this.moveAgentsOffUnlistedModels(provider, twice) : Effect.void;
    });
  }

  readonly moveAgentsOffUnlistedModels = Effect.fn("CustomEndpoints.moveAgentsOffUnlistedModels")(function* (
    this: CustomEndpoints,
    provider: AgentProvider,
    agentIds?: ReadonlySet<string>,
  ) {
    const models = this.available().filter((model) => model.provider === provider);
    const providerFallback = models.find((model) => model.id === defaultProviderModel(provider)) ?? models[0];
    if (!providerFallback) return;
    for (const agent of this.#agentsOffList(provider, models, agentIds)) {
      const listed = this.#agentModels(provider, agent, models) ?? models;
      const endpointId = endpointOfModel(agent.model);
      const onEndpoint = endpointId !== null && this.#hooks.endpointHarness(endpointId) !== null;
      const variant = provider === "acp" ? null : effortVariant(listed, agent.model);
      const family = provider === "acp" || variant ? null : newestOfFamily(listed, agent.model);
      const nearest =
        variant?.model ??
        family ??
        (provider === "acp"
          ? listed.find((model) => sameCustomAgent(model.id, agent.model) && !isCustomAgentDefaultModel(model.id))
          : undefined);
      // An agent on a saved endpoint never jumps to a model outside that endpoint. A route that is briefly
      // unavailable, or a model it stopped listing, leaves the agent where it is: the turn then fails visibly
      // and can be retried, instead of the answer quietly coming from another provider.
      if (onEndpoint && movesOutsideEndpoint(endpointId, nearest?.id ?? null)) continue;
      const backup = nearest || provider === "acp" ? null : this.#hooks.removedModelBackup(agent);
      const fallback = nearest ?? (provider === "acp" ? undefined : providerFallback);
      const keptEffort =
        family && family.reasoningEffortConfigurable !== false
          ? ([effortInModelId(agent.model), agent.reasoningEffort].find(
              (effort) => effort !== null && family.supportedReasoningEfforts.includes(effort),
            ) ?? null)
          : null;
      const moves = [
        ...(backup ? [backup] : []),
        ...(fallback
          ? [
              {
                agentId: agent.id,
                model: fallback.id,
                reasoningEffort: variant?.effort ?? keptEffort ?? fallback.defaultReasoningEffort,
              },
            ]
          : []),
      ];
      if (moves.length === 0) continue;
      const removed: AgentModelChoice = {
        provider,
        model: agent.model,
        ...(agent.providerAccountId ? { providerAccountId: agent.providerAccountId } : {}),
      };
      yield* Effect.firstSuccessOf(moves.map((move) => Effect.suspend(() => this.#hooks.applyAgentUpdate(move))))
        .pipe(toEndpointChangeFailed)
        .pipe(
          Effect.match({
            onFailure: (failure) => this.#hooks.emitError("agent_model_fallback_failed", failure.cause, agent.id),
            onSuccess: (moved) => {
              if (!variant) this.#hooks.noteModelRemoved(moved, removed);
            },
          }),
        );
    }
  }, Effect.uninterruptible).bind(this);

  #hasWorkInFlight(agent: AgentSummary): boolean {
    if (this.#mailbox.hasUnfinishedDelivery(agent.id)) return true;
    const active =
      this.#conversation.workingSnapshot(agent.id)?.activeTurnId ??
      (agent.threadId ? this.#store.database.readConversationRuntime(agent.id, agent.threadId).activeTurnId : null);
    return Boolean(active);
  }
}

function listedModelIds(endpointId: string, harness: CustomProviderHarness, modelIds: readonly string[]): string[] {
  return modelIds.map((modelId) => savedCustomModelId(endpointId, harness, modelId));
}

function endpointOfModel(model: string): string | null {
  // Two forms reach here: the agent stores "custom:<endpoint>:<model>" and a catalog lists
  // "<endpoint>/<model>". Reading only the slash form left the endpoint unknown, so the guard below
  // never fired and an unavailable Dani route was replaced by a model from another provider.
  return endpointOfAgentModel(model);
}

function isCustomAgentDefaultModel(model: string): boolean {
  return model.slice(model.indexOf("/") + 1) === CUSTOM_AGENT_DEFAULT_MODEL;
}

function sameCustomAgent(model: string, agentModel: string): boolean {
  const id = customAgentIdOfModel(model);
  return id !== null && id === customAgentIdOfModel(agentModel);
}

function effortVariant(
  models: readonly AgentModelOption[],
  modelId: string,
): { model: AgentModelOption; effort: AgentReasoningEffort } | null {
  for (const model of models) {
    if (model.reasoningEffortConfigurable === false || !modelId.startsWith(`${model.id}-`)) continue;
    const suffix = modelId.slice(model.id.length + 1);
    const effort = model.supportedReasoningEfforts.find((candidate) => candidate === suffix);
    if (effort) return { model, effort };
  }
  return null;
}

function effortInModelId(modelId: string): AgentReasoningEffort | null {
  return (
    modelId
      .toLowerCase()
      .split(/[-_]/u)
      .reverse()
      .find((part) => isReasoningEffort(part)) ?? null
  );
}

export class EndpointChangeFailed extends Schema.TaggedError<EndpointChangeFailed>()("EndpointChangeFailed", {
  cause: Schema.Defect(),
}) {}

export const { rewrap: toEndpointChangeFailed } = causeHelpers(EndpointChangeFailed);

/**
 * Whether a replacement would take an agent off the endpoint its stored model belongs to. An endpoint agent that
 * has no replacement on its own endpoint stays put rather than being moved to another provider.
 */
export function movesOutsideEndpoint(endpointId: string | null, replacement: string | null): boolean {
  if (endpointId === null) return false;
  if (replacement === null) return true;
  return endpointOfModel(replacement) !== endpointId;
}
