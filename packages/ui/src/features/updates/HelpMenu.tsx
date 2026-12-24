import type { CreditMediaModel } from "@dani-dex/contracts/credit-media";
import { CircleQuestionMark, DropdownMenu, MotionTooltip } from "@dani-dex/ui";
import { createSignal } from "solid-js";
import { useText } from "../../text";
import { CreditsExplainerDialog } from "../credits/CreditsExplainerDialog";
import { RailName } from "../window/RailName";
import { useRailPlace } from "../window/rail-place";
import { HelpMenuEntries, SendFeedbackEntry } from "./HelpMenuEntries";

export interface HelpMenuNews {
  headline: string;
  date: string;
}

export interface HelpMenuProps {
  news: readonly HelpMenuNews[];
  triggerClass?: string;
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

export function HelpMenu(props: HelpMenuProps) {
  const { t } = useText();
  const place = useRailPlace();
  const [open, setOpen] = createSignal(false);
  const [explaining, setExplaining] = createSignal(false);
  const explain = () => {
    props.onOpenCreditsExplainer?.();
    setExplaining(true);
  };
  return (
    <>
      <DropdownMenu.Root
        placement={place === "foot" ? "top-end" : "right-end"}
        gutter={10}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) props.onOpen?.();
        }}
      >
        <MotionTooltip content={t("app.help.label")} placement={place === "foot" ? "top" : "right"} suppressed={open()}>
          <DropdownMenu.Trigger class={props.triggerClass} aria-label={t("app.help.label")}>
            <CircleQuestionMark aria-hidden="true" />
            <RailName>{t("app.help.label")}</RailName>
          </DropdownMenu.Trigger>
        </MotionTooltip>
        <DropdownMenu.Portal>
          <DropdownMenu.Content class="agent-context-menu help-menu" aria-label={t("app.help.label")}>
            <HelpMenuEntries help={props} onExplainCredits={explain} />
            <SendFeedbackEntry help={props} />
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <CreditsExplainerDialog
        open={explaining()}
        onOpenChange={setExplaining}
        onOpenPrices={props.onOpenCreditPrices}
        models={props.creditModels}
      />
    </>
  );
}
