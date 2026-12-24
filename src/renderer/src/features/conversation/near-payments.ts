import type { AgentApproval } from "@dani-dex/contracts/ipc";
import { createEffect } from "solid-js";
import { createNearWalletStore } from "../vault/stores/near-wallet-store";

export function createNearPayments(local: () => boolean) {
  const wallet = createNearWalletStore();
  createEffect(local, (enabled) => {
    if (!enabled) return;
    const stop = wallet.subscribe();
    void wallet.refresh().catch(() => undefined);
    return stop;
  });
  const payment = (approval: AgentApproval) => {
    if (approval.kind !== "permissions" || !local()) return undefined;
    const requestId = String(approval.requestId);
    return wallet.state.status.payments.find((candidate) => candidate.requestId === requestId);
  };
  return { payment, wallet };
}
