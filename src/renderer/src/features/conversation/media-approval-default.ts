import type { CreditMediaGenerationKind } from "@dani-dex/contracts/credit-media";
import { mediaApprovalDefaultModelUpdate } from "@dani-dex/contracts/ipc";
import { saveMediaApprovalCredits } from "../servers/media-approval-credits-store";

export function desktopMediaApprovalDefault(serverId: () => string) {
  return async (kind: CreditMediaGenerationKind, model: string | null): Promise<void> => {
    await saveMediaApprovalCredits(serverId(), mediaApprovalDefaultModelUpdate(kind, model), window.daniDex.hostAdmin);
  };
}
