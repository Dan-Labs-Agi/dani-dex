import type { CreditMediaModel } from "@dani-dex/contracts/credit-media";

export interface HelpMenuNews {
  headline: string;
  date: string;
}

export interface HelpMenuProps {
  news: readonly HelpMenuNews[];
  onOpen?: () => void;
  onOpenWhatsNew: () => void;
  onOpenChangelog: () => void;
  onOpenGuides: () => void;
  onReportProblem: () => void;
  onSendFeedback: () => void;
  onOpenCreditsExplainer?: () => void;
  onOpenCreditPrices?: () => void;
  creditModels?: readonly CreditMediaModel[] | undefined;
}
