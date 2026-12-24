import { agentFolderCoverage, agentFolderName, agentFolderParent } from "@dani-dex/contracts/ipc";
import {
  buttonVariants,
  Check,
  ChevronDown,
  ConfirmDialog,
  DropdownMenu,
  Folder,
  FolderPlus,
  FolderX,
  Input,
  Search,
  TriangleAlert,
} from "@dani-dex/ui";
import { useText } from "@dani-dex/ui/text";
import { createMemo, createSignal, createUniqueId, For, Show } from "solid-js";
import { createMenuSearch } from "../../components/createMenuSearch";
import type { AgentFolders } from "./AgentFolders";

export interface ComposerFolderMenuProps {
  folders: AgentFolders;
  agentName: string;
  accessNote?: string | undefined;
  otherFolders: readonly string[];
  onOpen?: (() => void) | undefined;
}

interface FolderChoice {
  path: string;
  added: boolean;
  found: boolean;
}

const FOLDERS_WITHOUT_SEARCH = 7;

export function ComposerFolderMenu(props: ComposerFolderMenuProps) {
  const { t } = useText();
  const scopeId = createUniqueId();
  const accessNoteId = createUniqueId();
  const [query, setQuery] = createSignal("");
  const [clearing, setClearing] = createSignal({ open: false, count: 0 });
  const closeQuestion = () => setClearing((question) => ({ ...question, open: false }));
  const added = createMemo(() => props.folders.state.list?.folders ?? []);
  const choices = createMemo((): FolderChoice[] => {
    const list = props.folders.state.list;
    if (!list) return [];
    const folders = list.folders.map((folder) => folder.path);
    const others = [...new Set(props.otherFolders)].filter(
      (path) => agentFolderCoverage(path, { workspace: list.workspace, shared: list.shared, folders }) === null,
    );
    return [
      ...list.folders.map(({ path, found }) => ({ path, found, added: true })),
      ...others.map((path) => ({ path, found: true, added: false })),
    ];
  });
  const searchable = () => choices().length > FOLDERS_WITHOUT_SEARCH;
  const needle = () => (searchable() ? query().trim().toLowerCase() : "");
  const sharesName = (choice: FolderChoice) =>
    choices().some(
      (other) => other.path !== choice.path && agentFolderName(other.path) === agentFolderName(choice.path),
    );
  const shownText = (choice: FolderChoice) => (sharesName(choice) ? choice.path : agentFolderName(choice.path));
  const matches = createMemo(() => choices().filter((choice) => shownText(choice).toLowerCase().includes(needle())));
  const only = () => (added().length === 1 ? added()[0] : undefined);
  const value = () => {
    const folder = only();
    return folder ? agentFolderName(folder.path) : t("composer.folders.count", { count: added().length });
  };
  const search = createMenuSearch({
    row: '[role="menuitemcheckbox"]',
    enabled: searchable,
    enter: () => needle() !== "",
  });

  return (
    <Show when={props.folders.state.list !== null || props.folders.state.listFailed}>
      <DropdownMenu.Root
        placement="top-start"
        gutter={8}
        modal={false}
        onOpenChange={(open) => {
          if (!open) return;
          setQuery("");
          props.onOpen?.();
        }}
      >
        <DropdownMenu.Trigger
          class={[buttonVariants({ variant: "ghost", size: "xs" }), "composer-strip-button", "composer-folder-trigger"]}
          aria-label={added().length > 0 ? t("composer.folders.label", { value: value() }) : undefined}
          title={only()?.path}
        >
          <Folder aria-hidden="true" />
          <span>{added().length > 0 ? value() : t("composer.folders.title")}</span>
          <ChevronDown aria-hidden="true" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            class="composer-folder-menu"
            aria-label={t("composer.folders.title")}
            aria-describedby={props.accessNote ? `${scopeId} ${accessNoteId}` : scopeId}
            onOpenAutoFocus={search.onOpenAutoFocus}
            onFocusIn={search.onFocusIn}
          >
            <Show when={searchable()}>
              <div class="ui-search-select-search composer-folder-search">
                <Search aria-hidden="true" />
                <Input
                  ref={search.bindField}
                  class="ui-search-select-input composer-folder-search-input"
                  aria-label={t("composer.folders.search")}
                  placeholder={t("composer.folders.search")}
                  autocomplete="off"
                  spellcheck={false}
                  value={query()}
                  onValueChange={setQuery}
                  onKeyDown={search.onFieldKey}
                />
              </div>
            </Show>
            <div class="ui-menu-label composer-folder-head">
              <strong aria-hidden="true">{t("composer.folders.title")}</strong>
              <span id={scopeId}>{t("composer.folders.scope", { agent: props.agentName })}</span>
              <Show when={props.accessNote}>{(note) => <span id={accessNoteId}>{note()}</span>}</Show>
            </div>
            <div class="composer-folder-list" ref={search.bindList}>
              <Show when={props.folders.state.list !== null && needle() === ""}>
                <DropdownMenu.Item
                  role="menuitemcheckbox"
                  aria-checked={added().length === 0 ? "true" : "false"}
                  onSelectAfterClose={() => {
                    if (added().length > 0) setClearing({ open: true, count: added().length });
                  }}
                >
                  <FolderX aria-hidden="true" />
                  <span>{t("composer.folders.none")}</span>
                  <Show when={added().length === 0}>
                    <Check class="ui-menu-trailing" aria-hidden="true" />
                  </Show>
                </DropdownMenu.Item>
              </Show>
              <For each={matches()} keyed={(choice) => choice.path}>
                {(choice) => (
                  <DropdownMenu.Item
                    role="menuitemcheckbox"
                    aria-checked={choice().added ? "true" : "false"}
                    title={
                      choice().found
                        ? choice().path
                        : t("agentSettings.folders.notFound", { path: agentFolderParent(choice().path) })
                    }
                    onSelectAfterClose={() => {
                      const { path, added: inUse } = choice();
                      void (inUse ? props.folders.remove(path) : props.folders.add(path));
                    }}
                  >
                    <Show when={choice().found} fallback={<TriangleAlert aria-hidden="true" />}>
                      <Folder aria-hidden="true" />
                    </Show>
                    <span>{agentFolderName(choice().path)}</span>
                    <Show when={sharesName(choice())}>
                      <span class="composer-folder-parent">{agentFolderParent(choice().path)}</span>
                    </Show>
                    <Show when={choice().added}>
                      <Check class="ui-menu-trailing" aria-hidden="true" />
                    </Show>
                  </DropdownMenu.Item>
                )}
              </For>
              <Show when={matches().length === 0 && needle() !== ""}>
                <DropdownMenu.Item disabled>{t("common.noMatches")}</DropdownMenu.Item>
              </Show>
            </div>
            <DropdownMenu.Separator />
            <DropdownMenu.Item onSelectAfterClose={() => void props.folders.choose()}>
              <FolderPlus aria-hidden="true" />
              <span>{t("composer.folders.new")}</span>
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <ConfirmDialog
        open={clearing().open}
        tone="default"
        initialFocus="cancel"
        title={t("composer.folders.clearTitle", { agent: props.agentName, count: clearing().count })}
        description={t("composer.folders.clearDescription")}
        cancelLabel={t("common.cancel")}
        confirmLabel={t("common.remove")}
        onCancel={closeQuestion}
        onConfirm={() => {
          closeQuestion();
          void props.folders.clear();
        }}
      />
    </Show>
  );
}
