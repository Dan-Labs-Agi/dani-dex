import { Dialog, IconButton, X } from "@dani-dex/ui";
import { useText } from "@dani-dex/ui/text";
import { ContextImportPanel } from "../conversation/ContextImportPanel";
import { saveEntriesOnce } from "../conversation/context-import-save";
import { agentMemoriesPort } from "../conversation/memories-port";

const IMPORT_ROOM = 40;

export function FirstRunImportDialog(props: { agentId: string; agentName: string; onClose: () => void }) {
  const { t } = useText();
  const save = (texts: string[]) => {
    const port = agentMemoriesPort(props.agentId, props.agentName, null);
    return saveEntriesOnce(async () => (await port.list()).map((memory) => memory.text), port.create, texts);
  };
  return (
    <Dialog.Root open onOpenChange={(open) => !open && props.onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay class="agent-memories-overlay" />
        <Dialog.Content class="agent-memories-modal">
          <header class="agent-memories-header">
            <div class="agent-memories-heading">
              <Dialog.Title>{t("onboarding.import.title")}</Dialog.Title>
              <Dialog.Description>{t("onboarding.import.dialogDetail", { name: props.agentName })}</Dialog.Description>
            </div>
            <div class="agent-memories-header-actions">
              <IconButton label={t("common.close")} variant="ghost" onClick={() => props.onClose()}>
                <X />
              </IconButton>
            </div>
          </header>
          <div class="agent-memories-body">
            <ContextImportPanel room={IMPORT_ROOM} limit={IMPORT_ROOM} onSave={save} onClose={() => props.onClose()} />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
