import type { CreditsState } from "@dani-dex/contracts/credits";
import type { ServerSummary } from "@dani-dex/contracts/ipc";
import { creditsRailWallet } from "@dani-dex/ui/features/credits/credits-store";
import type { UsageCreditsProps } from "@dani-dex/ui/features/usage/UsageLimits";
import { createCreditAgentsRail } from "../servers/credit-agents-rail";
import { openCreditPrices } from "../servers/credit-prices";
import type { CreditAsksCalls, HostMediaApprovalCreditsCalls } from "../servers/media-approval-credits-store";
import { useCreditModels } from "./credits-context";

export function createCreditsCard(options: {
  state: () => CreditsState | null;
  available: () => boolean;
  server: () => ServerSummary | undefined;
  localServerId: () => string | null | undefined;
  calls: HostMediaApprovalCreditsCalls;
  asks: CreditAsksCalls;
  onBuy: (serverId: string | null) => void;
  onMove: () => void;
  openUrl: (url: string) => Promise<void>;
}) {
  const creditModels = useCreditModels();
  const wallet = () => creditsRailWallet(options.state(), options.server() ?? null, options.localServerId());
  const agents = createCreditAgentsRail({
    server: options.server,
    shown: options.available,
    calls: options.calls,
    asks: options.asks,
  });
  const card: UsageCreditsProps = {
    get onCredits() {
      return options.available() ? () => options.onBuy(wallet()?.serverId ?? null) : undefined;
    },
    get creditBalance() {
      return wallet()?.balance;
    },
    get creditWelcome() {
      return wallet()?.welcome;
    },
    get creditWalletName() {
      return wallet()?.name;
    },
    get onCreditMove() {
      return wallet()?.movable ? options.onMove : undefined;
    },
    onCreditPrices: () => openCreditPrices(options.openUrl),
    get creditAgents() {
      return agents.agents();
    },
    get onCreditAgentsChange() {
      return agents.change();
    },
    get creditAsk() {
      return agents.ask();
    },
    get onCreditAskChange() {
      return agents.changeAsk();
    },
    get creditModels() {
      return creditModels();
    },
  };
  return { wallet, card };
}
