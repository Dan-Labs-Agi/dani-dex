import { dirname } from "node:path";
import { INPUT_LIMITS } from "@dani-dex/contracts/input-limits";
import {
  type AgentMode,
  type ApprovalAutomationPreference,
  agentAutoApprovalEnabled,
  agentMode,
  DEFAULT_APPROVAL_AUTOMATION_PREFERENCE,
  heldAgentMode,
  isApprovalAutomationPreference,
} from "@dani-dex/contracts/ipc";
import { isBoolean, isDynamicRecord, isString } from "@dani-dex/contracts/runtime-values";
import { sourceText } from "@dani-dex/i18n/source";
import { Effect, Result, Semaphore } from "effect";
import { dataFilePath } from "../backend/files/data-file-path";
import { isMissingFileError } from "../backend/files/file-errors";
import { PreferenceFileFailure, readPreferenceFile, writePreferenceFile } from "./preference-file";

export const APPROVAL_AUTOMATION_FILE = "dani-dex-approval-automation-v4.json";
const VERSION_3_FILE = "dani-dex-approval-automation-v3.json";
export const OLDER_APPROVAL_AUTOMATION_FILES = [
  VERSION_3_FILE,
  "dani-dex-approval-automation-v2.json",
  "dani-dex-approval-automation-v1.json",
] as const;

const DENY_ALL: ApprovalAutomationPreference = { defaultAutoApprove: false, autoApproveOverrides: {} };

const TURBO_ON: ApprovalAutomationPreference = { defaultAutoApprove: true, autoApproveOverrides: {} };

export const readApprovalAutomation = Effect.fn("ApprovalAutomation.read")(function* (
  path: string,
  knownAgentIds: Iterable<string>,
  legacyPaths: readonly string[] = [],
): Effect.fn.Return<ApprovalAutomationPreference, PreferenceFileFailure> {
  const loaded = yield* Effect.result(
    legacyPaths.reduce(
      (read, legacyPath) =>
        read.pipe(
          Effect.catch((failure) =>
            isMissingFileError(failure.cause) ? readPreferenceFile(legacyPath, (value) => value) : Effect.fail(failure),
          ),
        ),
      readPreferenceFile(path, (value) => value),
    ),
  );
  if (Result.isFailure(loaded)) {
    const error = loaded.failure.cause;
    if (isMissingFileError(error)) return { ...DEFAULT_APPROVAL_AUTOMATION_PREFERENCE, autoApproveOverrides: {} };
    if (error instanceof SyntaxError) return DENY_ALL;
    return yield* loaded.failure;
  }
  const parsed = loaded.success;
  if (!isDynamicRecord(parsed)) return DENY_ALL;
  if (parsed.version === 4 && isApprovalAutomationPreference(parsed))
    return (yield* savedByOlderBuild(path)) ?? preferenceOf(parsed);
  if (parsed.version === 3 && isApprovalAutomationPreference(parsed)) return preferenceOf(parsed);
  if (parsed.version === 2 && isBoolean(parsed.turbo) && isApprovalAutomationPreference(parsed)) {
    if (parsed.turbo) return TURBO_ON;
    return { defaultAutoApprove: parsed.defaultAutoApprove, autoApproveOverrides: parsed.autoApproveOverrides };
  }
  if (parsed.version === 1 && isBoolean(parsed.turbo)) {
    const ids = parsed.autoApproveAgentIds;
    if (Array.isArray(ids) && ids.length <= INPUT_LIMITS.agents && ids.every(isString)) {
      if (parsed.turbo) return yield* writeApprovalAutomation(path, TURBO_ON);
      const granted = new Set(ids);
      return yield* writeApprovalAutomation(path, {
        defaultAutoApprove: true,
        autoApproveOverrides: Object.fromEntries([...knownAgentIds].map((id) => [id, granted.has(id)])),
      });
    }
  }
  return DENY_ALL;
});

function preferenceOf(saved: ApprovalAutomationPreference): ApprovalAutomationPreference {
  return {
    defaultAutoApprove: saved.defaultAutoApprove,
    autoApproveOverrides: saved.autoApproveOverrides,
    ...(saved.modes ? { modes: saved.modes } : {}),
  };
}

function version3Path(path: string): string {
  return dataFilePath(dirname(path), VERSION_3_FILE);
}

const savedByOlderBuild = Effect.fn("ApprovalAutomation.savedByOlderBuild")(function* (path: string) {
  const read = yield* Effect.result(readPreferenceFile(version3Path(path), (value) => value));
  if (Result.isFailure(read) || !isDynamicRecord(read.success)) return null;
  const saved = read.success;
  const older = saved.version === 3 && saved.copyOfVersion === undefined && isApprovalAutomationPreference(saved);
  return older ? preferenceOf(saved) : null;
});

function version3Copy({ modes = {}, ...preference }: ApprovalAutomationPreference) {
  const entries = Object.entries(modes);
  const yolo = entries.filter(([, mode]) => mode === "yolo");
  return {
    version: 3,
    copyOfVersion: 4,
    defaultAutoApprove: preference.defaultAutoApprove,
    autoApproveOverrides: {
      ...preference.autoApproveOverrides,
      ...Object.fromEntries(yolo.map(([agentId]) => [agentId, false])),
    },
    modes: Object.fromEntries(entries.filter(([, mode]) => mode !== "yolo")),
  };
}

const writeApprovalAutomation = Effect.fn("ApprovalAutomation.write")(function* (
  path: string,
  preference: ApprovalAutomationPreference,
) {
  yield* writePreferenceFile(version3Path(path), version3Copy(preference));
  yield* writePreferenceFile(path, { version: 4, ...preference });
  return { ...preference, autoApproveOverrides: { ...preference.autoApproveOverrides } };
});

export interface AgentApprovalGrant {
  agentId: string;
  autoApprove: boolean;
  mode?: AgentMode;
}

export interface ApprovalAutomationOptions {
  path: string;
  initial: ApprovalAutomationPreference;
  knownAgentIds: () => Iterable<string>;
}

export class ApprovalAutomation {
  readonly #path: string;
  readonly #knownAgentIds: () => Iterable<string>;
  #preference: ApprovalAutomationPreference;
  #writes = Semaphore.makeUnsafe(1);
  readonly #deletingAgentIds = new Set<string>();
  readonly #listeners = new Set<(preference: ApprovalAutomationPreference) => void>();

  constructor(options: ApprovalAutomationOptions) {
    this.#path = options.path;
    this.#knownAgentIds = options.knownAgentIds;
    this.#preference = options.initial;
  }

  current(): ApprovalAutomationPreference {
    const known = new Set(this.#knownAgentIds());
    return {
      defaultAutoApprove: this.#preference.defaultAutoApprove,
      autoApproveOverrides: Object.fromEntries(
        Object.entries(this.#preference.autoApproveOverrides).filter(([id]) => known.has(id)),
      ),
      modes: Object.fromEntries(Object.entries(this.#preference.modes ?? {}).filter(([id]) => known.has(id))),
    };
  }

  autoApproves(agentId: string): boolean {
    return (
      !this.#deletingAgentIds.has(agentId) &&
      new Set(this.#knownAgentIds()).has(agentId) &&
      agentAutoApprovalEnabled(this.#preference, agentId)
    );
  }

  mode(agentId: string): AgentMode {
    const mode = agentMode(this.#preference, agentId);
    return mode === "bypass" && !this.autoApproves(agentId) ? "ask" : mode;
  }

  subscribe(listener: (preference: ApprovalAutomationPreference) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  set(input: AgentApprovalGrant): Effect.Effect<ApprovalAutomationPreference, PreferenceFileFailure> {
    return this.#writes.withPermit(
      Effect.suspend(() => {
        if (input.autoApprove && this.#deletingAgentIds.has(input.agentId)) {
          return Effect.fail(
            new PreferenceFileFailure({ cause: new Error(sourceText("error.agent.approvalWhileDeleting")) }),
          );
        }
        return this.#apply(input);
      }),
    );
  }

  deleteAgent<E>(
    agentId: string,
    remove: () => Effect.Effect<void, E>,
  ): Effect.Effect<void, E | PreferenceFileFailure> {
    return Effect.suspend(() => {
      this.#deletingAgentIds.add(agentId);
      return this.#writes.withPermit(this.#apply({ agentId, autoApprove: false })).pipe(
        Effect.andThen(Effect.suspend(remove)),
        Effect.ensuring(
          Effect.sync(() => {
            this.#deletingAgentIds.delete(agentId);
          }),
        ),
      );
    }).pipe(Effect.uninterruptible);
  }

  #apply = Effect.fn("ApprovalAutomation.apply")(function* (this: ApprovalAutomation, input: AgentApprovalGrant) {
    const next = this.#next(input);
    const previous = this.#preference;
    this.#preference = next;
    const saved = yield* Effect.result(writeApprovalAutomation(this.#path, next));
    if (Result.isFailure(saved)) {
      this.#preference = previous;
      return yield* saved.failure;
    }
    const current = this.current();
    for (const listener of this.#listeners) listener(this.current());
    return current;
  }, Effect.uninterruptible);

  #next(input: AgentApprovalGrant): ApprovalAutomationPreference {
    const known = new Set(this.#knownAgentIds());
    const overrides = new Map(Object.entries(this.#preference.autoApproveOverrides).filter(([id]) => known.has(id)));
    const modes = new Map(Object.entries(this.#preference.modes ?? {}).filter(([id]) => known.has(id)));
    modes.delete(input.agentId);
    const held = heldAgentMode(input.mode);
    if (known.has(input.agentId)) {
      overrides.set(input.agentId, input.autoApprove && held === null);
      if (held) modes.set(input.agentId, held);
    }
    return {
      defaultAutoApprove: this.#preference.defaultAutoApprove,
      autoApproveOverrides: Object.fromEntries(overrides),
      modes: Object.fromEntries(modes),
    };
  }
}
