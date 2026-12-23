import type {
  AttachmentImportEvent,
  DaniDexDesktopApi,
  FilePreview,
  OpenAttachmentInput,
  OpenSharedFileInput,
  OpenWorkspaceFileInput,
  WorkspaceDirectory,
} from "@dani-dex/contracts/ipc";
import { filePreviewForPath } from "../../stories/file-previews";
import type { Listener } from "./mock-support";

function mockFilePreview(path: string, fallbackName: string): FilePreview {
  return (
    filePreviewForPath(path) ?? {
      name: path.split("/").at(-1) ?? fallbackName,
      size: 0,
      mimeType: "application/octet-stream",
      previewKind: "none",
      bytes: null,
    }
  );
}

function mockWorkspaceDirectory(path: string): WorkspaceDirectory {
  const folder = path.replace(/\/+$/u, "") || ".";
  const child = (name: string) => (folder === "." ? name : `${folder}/${name}`);
  const modifiedAt = Date.UTC(2026, 9, 1, 9, 30);
  return {
    name: folder.split("/").at(-1) ?? folder,
    path: folder,
    root: "/Users/demo/dani-dex/Agents/research",
    parentPath: folder === "." ? null : folder.split("/").slice(0, -1).join("/") || ".",
    entries: [
      { name: "sources", path: child("sources"), kind: "directory", size: 0, modifiedAt },
      { name: "brief.md", path: child("brief.md"), kind: "file", size: 4_812, modifiedAt },
      { name: "notes.txt", path: child("notes.txt"), kind: "file", size: 1_204, modifiedAt },
    ],
    truncated: false,
  };
}

export function createMockAgentFiles(
  attachmentListeners: Set<Listener<AttachmentImportEvent>>,
): Pick<
  DaniDexDesktopApi["agent"],
  | "chooseAttachments"
  | "importAttachmentData"
  | "onAttachmentImport"
  | "retryAttachmentImport"
  | "discardAttachmentImport"
  | "discardDraftAttachment"
  | "downloadAttachments"
  | "openAttachment"
  | "stopAttachmentDownload"
  | "onAttachmentDownload"
  | "openSharedFile"
  | "openWorkspaceFile"
  | "previewSharedFile"
  | "releaseFilePreview"
  | "addPreviewPage"
  | "previewWorkspaceFile"
  | "listWorkspaceDirectory"
> {
  return {
    chooseAttachments: async (_input) => [],
    importAttachmentData: async (data) =>
      data.map((file) => ({
        id: crypto.randomUUID(),
        name: file.name,
        mimeType: file.mimeType,
        size: file.bytes.byteLength,
        kind: file.mimeType.startsWith("image/") ? ("image" as const) : ("file" as const),
        previewKind: file.mimeType.startsWith("image/") ? ("image" as const) : ("none" as const),
        previewUrl: URL.createObjectURL(new Blob([new Uint8Array(file.bytes)], { type: file.mimeType })),
      })),
    onAttachmentImport: (listener) => {
      attachmentListeners.add(listener);
      return () => attachmentListeners.delete(listener);
    },
    retryAttachmentImport: () => undefined,
    discardAttachmentImport: () => undefined,
    discardDraftAttachment: async () => undefined,
    downloadAttachments: async () => {
      throw new Error("ZIP downloads are available in the desktop app.");
    },
    openAttachment: async (_input: OpenAttachmentInput) => undefined,
    stopAttachmentDownload: async () => undefined,
    onAttachmentDownload: () => () => undefined,
    openSharedFile: async (_input: OpenSharedFileInput) => undefined,
    openWorkspaceFile: async (_input: OpenWorkspaceFileInput) => undefined,
    previewSharedFile: async (input: OpenSharedFileInput) => mockFilePreview(input.path, "shared-file"),
    releaseFilePreview: async () => undefined,
    addPreviewPage: async () => null,
    previewWorkspaceFile: async (input: OpenWorkspaceFileInput) => {
      if (!/\.[^/]+$/u.test(input.path)) throw new Error("Workspace path is not a file.");
      return mockFilePreview(input.path, "workspace-file");
    },
    listWorkspaceDirectory: async (input: OpenWorkspaceFileInput) => mockWorkspaceDirectory(input.path),
  };
}
