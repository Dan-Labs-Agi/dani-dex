import { CONTEXT_IMPORT_PROMPTS, type ContextImportSource } from "@openbot/contracts/context-import-prompts";
import { INPUT_LIMITS } from "@openbot/contracts/input-limits";
import { Button, Textarea } from "@openbot/ui";
import { useText } from "@openbot/ui/text";
import { createStore, For, onSettled, Show } from "solid-js";
import { appPort } from "../../app-port";
import { type ImportEntry, type ImportProvider, parseImport, redactImportText } from "./context-import";
import { ProviderMark } from "./ProviderMark";

const SOURCE_OF: Record<ImportProvider, ContextImportSource> = {
  Instinct: "instinct",
  "Grok Bot": "grok-bot",
  ChatGPT: "chatgpt",
  Claude: "claude",
};

/** Where each source is opened after its prompt is copied. Instinct is reached over WhatsApp. */
const OPEN_URL: Record<ImportProvider, string> = {
  Instinct: "https://wa.me/16508702892",
  "Grok Bot": "https://grok.com/",
  ChatGPT: "https://chatgpt.com/",
  Claude: "https://claude.ai/new",
};

function promptFor(provider: ImportProvider | null): string {
  return CONTEXT_IMPORT_PROMPTS[SOURCE_OF[provider ?? "ChatGPT"]];
}

export function ContextImportPanel(props: {
  room: number;
  limit: number;
  /** Open the provider cards immediately (used inside first-run). */
  startOpen?: boolean;
  /** Saves the texts and returns the ones that failed. Already-saved texts must be skipped by the caller. */
  onSave: (texts: string[]) => Promise<string[]>;
}) {
  const { t, errorMessage } = useText();
  const [state, setState] = createStore<{
    open: boolean;
    provider: ImportProvider | null;
    pasted: string;
    entries: ImportEntry[] | null;
    rejected: string[];
    copied: boolean;
    status: string | null;
    saving: boolean;
  }>({
    open: props.startOpen ?? false,
    provider: null,
    pasted: "",
    entries: null,
    rejected: [],
    copied: false,
    status: null,
    saving: false,
  });
  let copiedTimer: ReturnType<typeof setTimeout> | undefined;
  onSettled(() => () => clearTimeout(copiedTimer));
  const maxLen = INPUT_LIMITS.agentMemoryText;

  const room = () => Math.max(0, props.room);
  const tooLong = (e: ImportEntry) => e.text.length > maxLen;
  const selected = () => (state.entries ?? []).filter((e) => e.keep && !tooLong(e) && e.text.trim().length > 0);
  const willSave = () => selected().slice(0, room());
  const overCapacity = () => selected().slice(room());

  function reset() {
    if (state.saving) return;
    clearTimeout(copiedTimer);
    setState((draft) => {
      draft.provider = null;
      draft.pasted = "";
      draft.entries = null;
      draft.rejected = [];
      draft.status = null;
      draft.copied = false;
    });
  }
  async function copy(): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(promptFor(state.provider));
      setState((draft) => {
        draft.copied = true;
      });
      clearTimeout(copiedTimer);
      copiedTimer = setTimeout(
        () =>
          setState((draft) => {
            draft.copied = false;
          }),
        2000,
      );
      return true;
    } catch {
      return false;
    }
  }
  /** Copies the prompt for the chosen provider; the user pastes it into that provider themselves. */
  async function start(name: ImportProvider) {
    setState((draft) => {
      draft.provider = name;
    });
    const problems: string[] = [];
    if (!(await copy())) problems.push(t("conversation.contextImport.copyFailed"));
    try {
      await appPort().openUrl(OPEN_URL[name]);
    } catch {
      problems.push(t("conversation.contextImport.openManually", { provider: name }));
    }
    setState((draft) => {
      draft.status = problems.length ? problems.join(" ") : null;
    });
  }
  function preview() {
    const p = state.provider;
    if (!p || !state.pasted.trim()) return;
    const result = parseImport(state.pasted, p);
    setState((draft) => {
      draft.entries = result.entries;
      draft.rejected = result.rejected;
      draft.pasted = redactImportText(draft.pasted);
      draft.status = result.entries.length ? null : t("conversation.contextImport.noneFound");
    });
  }
  function setText(id: number, text: string) {
    setState((draft) => {
      draft.entries = (draft.entries ?? []).map((e) => (e.id === id ? { ...e, text } : e));
    });
  }
  function setKeep(id: number, keep: boolean) {
    setState((draft) => {
      draft.entries = (draft.entries ?? []).map((e) => (e.id === id ? { ...e, keep } : e));
    });
  }
  async function save() {
    // Edits can add secret-like text after the preview, so everything is cleaned again here.
    const items = willSave().map((item) => ({ id: item.id, text: redactImportText(item.text.trim()) }));
    if (!items.length || state.saving) return;
    setState((draft) => {
      draft.saving = true;
    });
    try {
      const failed = new Set(await props.onSave(items.map((item) => item.text)));
      const savedIds = new Set(items.filter((item) => !failed.has(item.text)).map((item) => item.id));
      const remaining = (state.entries ?? []).filter((entry) => !savedIds.has(entry.id));
      const savedCount = savedIds.size;
      setState((draft) => {
        draft.status =
          failed.size > 0
            ? t("conversation.contextImport.savedPartial", { saved: savedCount, failed: failed.size })
            : t("conversation.contextImport.savedAll", { count: savedCount });
      });
      if (remaining.length > 0) {
        setState((draft) => {
          draft.entries = remaining;
        });
      } else {
        setState((draft) => {
          draft.entries = null;
        });
        setState((draft) => {
          draft.pasted = "";
        });
        setState((draft) => {
          draft.provider = null;
        });
      }
    } catch (caught) {
      setState((draft) => {
        draft.status = errorMessage(caught, t("conversation.contextImport.saveFailed"));
      });
    } finally {
      setState((draft) => {
        draft.saving = false;
      });
    }
  }

  return (
    <section class="agent-memory-composer context-import-root" aria-label={t("conversation.contextImport.sectionAria")}>
      <Show
        when={state.open}
        fallback={
          <div class="agent-memory-composer-actions">
            <Button
              size="sm"
              variant="default"
              onClick={() =>
                setState((draft) => {
                  draft.open = true;
                })
              }
            >
              {t("conversation.contextImport.button")}
            </Button>
          </div>
        }
      >
        <Show when={!state.provider}>
          <div class="context-import-cards">
            <For each={["Instinct", "Grok Bot", "ChatGPT", "Claude"] as const}>
              {(name) => (
                <Button
                  type="button"
                  variant="ghost"
                  class="context-import-card"
                  aria-label={t("conversation.contextImport.importFrom", { provider: name })}
                  onClick={() => void start(name)}
                >
                  <ProviderMark name={name} />
                  <strong>{name}</strong>
                </Button>
              )}
            </For>
          </div>
          <p class="context-import-caption">{t("conversation.contextImport.cardNote")}</p>
          <div class="agent-memory-composer-actions">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                reset();
                setState((draft) => {
                  draft.open = false;
                });
              }}
            >
              {t("conversation.contextImport.close")}
            </Button>
          </div>
        </Show>
        <Show when={state.provider && !state.entries}>
          <p class="context-import-step">
            {t("conversation.contextImport.stepSend", { provider: state.provider ?? "" })}
          </p>
          <p class="context-import-hint">
            {t("conversation.contextImport.openManually", { provider: state.provider ?? "" })}
          </p>
          <p class="context-import-prompt">{promptFor(state.provider)}</p>
          <div class="agent-memory-composer-actions">
            <Button size="sm" variant="default" onClick={() => void copy()}>
              {state.copied ? t("conversation.contextImport.copied") : t("conversation.contextImport.copyPrompt")}
            </Button>
          </div>
          <p class="context-import-step">
            {t("conversation.contextImport.stepPaste", { provider: state.provider ?? "" })}
          </p>
          <Textarea
            rows={6}
            value={state.pasted}
            placeholder={t("conversation.contextImport.pastePlaceholder")}
            aria-label={t("conversation.contextImport.pasteAria")}
            onValueChange={(value) =>
              setState((draft) => {
                draft.pasted = value;
              })
            }
          />
          <div class="agent-memory-composer-actions">
            <Button size="sm" variant="ghost" onClick={reset}>
              {t("conversation.contextImport.back")}
            </Button>
            <Button size="sm" variant="default" disabled={!state.pasted.trim()} onClick={preview}>
              {t("conversation.contextImport.preview")}
            </Button>
          </div>
        </Show>
        <Show when={state.entries}>
          {(list) => (
            <>
              <p>
                {t("conversation.contextImport.found", {
                  count: list().length,
                  saving: willSave().length,
                  room: room(),
                  limit: props.limit,
                })}
              </p>
              <For each={list()}>
                {(entry) => (
                  <div>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-pressed={entry.keep ? "true" : "false"}
                      disabled={state.saving}
                      onClick={() => setKeep(entry.id, !entry.keep)}
                    >
                      {entry.keep ? t("conversation.contextImport.keepYes") : t("conversation.contextImport.keepNo")}
                    </Button>
                    <Textarea
                      rows={2}
                      value={entry.text}
                      aria-label={t("conversation.contextImport.entryAria")}
                      disabled={state.saving}
                      onValueChange={(v) => setText(entry.id, v)}
                    />
                    <Show when={tooLong(entry)}>
                      <p role="alert">
                        {t("conversation.contextImport.tooLong", { length: entry.text.length, max: maxLen })}
                      </p>
                    </Show>
                    <Show when={entry.redacted}>
                      <p>{t("conversation.contextImport.redactedNote")}</p>
                    </Show>
                  </div>
                )}
              </For>
              <Show when={state.rejected.length > 0}>
                <p role="alert">
                  {t("conversation.contextImport.rejected", {
                    count: state.rejected.length,
                    sample: state.rejected
                      .slice(0, 3)
                      .map((line) => line.slice(0, 60))
                      .join(" / "),
                  })}
                </p>
              </Show>
              <Show when={overCapacity().length > 0}>
                <p role="alert">{t("conversation.contextImport.overCapacity", { count: overCapacity().length })}</p>
              </Show>
              <div class="agent-memory-composer-actions">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={state.saving}
                  onClick={() =>
                    setState((draft) => {
                      draft.entries = null;
                    })
                  }
                >
                  {t("conversation.contextImport.back")}
                </Button>
                <Button
                  size="sm"
                  variant="default"
                  disabled={state.saving || !willSave().length}
                  loading={state.saving}
                  onClick={() => void save()}
                >
                  {t("conversation.contextImport.save", { count: willSave().length })}
                </Button>
              </div>
            </>
          )}
        </Show>
        <Show when={state.status}>{(m) => <p role="status">{m()}</p>}</Show>
      </Show>
    </section>
  );
}
