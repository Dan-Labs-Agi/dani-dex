import type { JSX } from "@solidjs/web";
import { AmbientMotion, useAmbientMotion } from "../../ambient-motion";
import { documentFocused } from "../../document-focus";
import { ChiefCharacter } from "../agents/AgentAvatar";
import { AccountLight } from "./AccountLight";

const PRODUCT_NAME = "Dani Dex";

interface AccountStageProps {
  beat?: string;
  children: JSX.Element;
  corner?: JSX.Element;
  greeting?: boolean;
  lang?: string;
  ref?: (screen: HTMLElement) => void;
}

export function AccountStage(props: AccountStageProps) {
  const ambientMotion = useAmbientMotion(documentFocused);
  return (
    <main
      class="account-login-screen account-stage"
      lang={props.lang}
      data-ambient-motion={ambientMotion() ? undefined : "paused"}
      ref={(element) => props.ref?.(element)}
    >
      <div class="account-stage-top">
        <header class="account-stage-brand">
          <ChiefCharacter class="account-login-logo" greeting={props.greeting} />
          <span class="account-login-wordmark">{PRODUCT_NAME}</span>
        </header>
        {props.corner}
      </div>
      {props.children}
      <AmbientMotion when={ambientMotion()}>
        <AccountLight beat={props.beat} />
      </AmbientMotion>
    </main>
  );
}
