import type { AttachmentSummary, DaniDexDesktopApi, FilePreview } from "@dani-dex/contracts/ipc";
import type { AttachmentMediaSource } from "@dani-dex/ui/features/conversation/AttachmentCards";
import type { ChannelMemoriesApi } from "../conversation/memories-port";
import type { EventRoutinesApi } from "../conversation/routine-webhooks-api";
import type { ChannelRoutinesApi } from "../conversation/routines-port";
import type { ChannelFoldersApi } from "./channel-folders-port";

export interface ChannelsPort {
  agent: Pick<
    DaniDexDesktopApi["agent"],
    | "channelCommand"
    | "chooseAttachments"
    | "listChannels"
    | "openAttachment"
    | "readChannel"
    | "respondToApproval"
    | "respondToBrowserSecret"
    | "respondToBrowserTakeover"
    | "respondToPrompt"
  > &
    ChannelMemoriesApi &
    ChannelRoutinesApi &
    Partial<Pick<DaniDexDesktopApi["agent"], "discardDraftAttachment" | "downloadAttachments">> &
    Partial<Pick<DaniDexDesktopApi["agent"], "deleteChannelMessage">> &
    Partial<Pick<DaniDexDesktopApi["agent"], "setChannelImage">> &
    Partial<
      Pick<
        DaniDexDesktopApi["agent"],
        "readMediaApproval" | "respondToMediaApproval" | "respondToCreditsHold" | "setCreditsAskMuted"
      >
    > &
    Partial<ChannelFoldersApi & Pick<DaniDexDesktopApi["agent"], "chooseChannelFolder">> &
    Partial<
      Pick<
        DaniDexDesktopApi["agent"],
        "clearChannelContext" | "compactChannelContext" | "channelCompactAvailability" | "deleteChannelHistory"
      >
    >;
  eventRoutines?: EventRoutinesApi | undefined;
  browser: Pick<DaniDexDesktopApi["browser"], "capturePreview">;
  openUrl: DaniDexDesktopApi["openUrl"];
  fileActions: "native" | "browser";
  previewAttachment?: (attachment: AttachmentSummary) => Promise<FilePreview>;
  attachmentMedia?: AttachmentMediaSource;
  visualPage?: (attachment: AttachmentSummary) => Promise<string>;
  importAttachments?: (files: File[]) => Promise<AttachmentSummary[]>;
  onAttachmentImport?: DaniDexDesktopApi["agent"]["onAttachmentImport"];
}

export function channelsPort(): ChannelsPort {
  const api = window.daniDex;
  return {
    agent: api.agent,
    browser: api.browser,
    openUrl: (url) => api.openUrl(url),
    fileActions: "native",
    onAttachmentImport: (listener) => api.agent.onAttachmentImport(listener),
  };
}
