import { ATTACHMENT_LIMITS, INPUT_LIMITS } from "@openbot/contracts/input-limits";
import type {
  AttachmentImportEvent,
  AttachmentImportProgress,
  DraftAttachment,
  ImportAttachmentsInput,
  OpenBotDesktopApi,
} from "@openbot/contracts/ipc";
import { webUtils } from "electron";
import { clipboardFiles } from "./clipboard-files";

interface NamedFile {
  file: File;
  name: string;
}

interface AttachmentImportsOptions {
  getSelectedServerId: () => string;
  subscribeProgress: (listener: (progress: AttachmentImportProgress) => void) => void;
  importAttachments: (serverId: string, input: ImportAttachmentsInput) => Promise<DraftAttachment[]>;
}

export function createAttachmentImports({
  getSelectedServerId,
  subscribeProgress,
  importAttachments,
}: AttachmentImportsOptions): Pick<
  OpenBotDesktopApi["agent"],
  "onAttachmentImport" | "retryAttachmentImport" | "discardAttachmentImport"
> {
  const attachmentImportListeners = new Set<(event: AttachmentImportEvent) => void>();

  function emitAttachmentImport(event: AttachmentImportEvent): void {
    for (const listener of attachmentImportListeners) listener(event);
  }

  const attachmentImportFiles = new Map<string, { serverId: string; files: NamedFile[] }>();

  subscribeProgress((progress) => {
    if (attachmentImportFiles.has(progress.requestId)) emitAttachmentImport({ type: "progress", ...progress });
  });

  async function importFiles(files: File[]): Promise<void> {
    if (files.length === 0) return;
    const serverId = getSelectedServerId();
    const named = files.map((file) => ({ file, name: file.name || `pasted-${Date.now()}.png` }));
    const fits = ({ file }: NamedFile) => file.size <= ATTACHMENT_LIMITS.fileBytes;
    const fitting = named.filter(fits);
    const tooLarge = named.filter((file) => !fits(file));
    const overLimit =
      files.length > INPUT_LIMITS.attachments ||
      fitting.reduce((sum, { file }) => sum + file.size, 0) > ATTACHMENT_LIMITS.totalBytes;
    if (overLimit) {
      await runAttachmentImport(crypto.randomUUID(), serverId, named, false);
      return;
    }
    const imports = fitting.map((file) => runAttachmentImport(crypto.randomUUID(), serverId, [file], true));
    if (tooLarge.length > 0)
      imports.push(runAttachmentImport(crypto.randomUUID(), serverId, tooLarge, false, Promise.all(imports)));
    await Promise.all(imports);
  }

  async function runAttachmentImport(
    requestId: string,
    serverId: string,
    named: NamedFile[],
    retryable: boolean,
    reportAfter: Promise<unknown> = Promise.resolve(),
  ): Promise<void> {
    if (retryable) attachmentImportFiles.set(requestId, { serverId, files: named });
    emitAttachmentImport({
      type: "started",
      requestId,
      serverId,
      files: retryable ? named.map(({ file, name }) => ({ name, size: file.size })) : [],
    });
    try {
      const input: ImportAttachmentsInput = { paths: [], data: [], requestId };
      for (const { file, name } of named) {
        const path = webUtils.getPathForFile(file);
        if (path) input.paths.push(path);
        else {
          input.data.push({
            name,
            mimeType: file.type,
            bytes: new Uint8Array(await file.arrayBuffer()),
          });
        }
      }
      const attachments = await importAttachments(serverId, input);
      attachmentImportFiles.delete(requestId);
      emitAttachmentImport({ type: "completed", requestId, serverId, attachments });
    } catch (error) {
      await reportAfter;
      emitAttachmentImport({
        type: "error",
        requestId,
        serverId,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  function isConversationDropTarget(target: EventTarget | null): boolean {
    const conversation = document.querySelector(".conversation-panel");
    return target instanceof Node && Boolean(conversation?.contains(target));
  }

  window.addEventListener("dragover", (event) => {
    if (!isConversationDropTarget(event.target)) return;
    if ([...(event.dataTransfer?.items ?? [])].some((item) => item.kind === "file")) {
      event.preventDefault();
    }
  });
  window.addEventListener("drop", (event) => {
    if (!isConversationDropTarget(event.target)) return;
    const files = [...(event.dataTransfer?.files ?? [])];
    if (!files.length) return;
    event.preventDefault();
    void importFiles(files);
  });
  window.addEventListener("paste", (event) => {
    const files = clipboardFiles(event.clipboardData);
    if (files.length) {
      event.preventDefault();
      void importFiles(files);
    }
  });
  window.addEventListener("change", (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || input.dataset.openbotAttachmentPicker !== "true") return;
    void importFiles([...(input.files ?? [])]);
  });

  return {
    onAttachmentImport: (listener) => {
      attachmentImportListeners.add(listener);
      return () => attachmentImportListeners.delete(listener);
    },
    retryAttachmentImport: (requestId) => {
      const entry = attachmentImportFiles.get(requestId);
      if (entry) void runAttachmentImport(requestId, entry.serverId, entry.files, true);
    },
    discardAttachmentImport: (requestId) => {
      attachmentImportFiles.delete(requestId);
    },
  };
}
