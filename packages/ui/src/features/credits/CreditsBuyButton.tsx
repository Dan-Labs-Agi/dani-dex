import { Button } from "@dani-dex/ui";
import "./credits-rail.css";

function GlowSpin() {
  return (
    <>
      <span class="credits-rail-spin credits-rail-spin-a" />
      <span class="credits-rail-spin credits-rail-spin-b" />
      <span class="credits-rail-spin credits-rail-spin-c" />
      <span class="credits-rail-spin credits-rail-spin-d" />
    </>
  );
}

export function CreditsBuyButton(props: { label: string; size?: "xs" | "sm" | undefined; onBuy: () => void }) {
  return (
    <Button type="button" size={props.size ?? "xs"} class="credits-rail-buy" onClick={props.onBuy}>
      <span class="credits-rail-buy-star" aria-hidden="true">
        <span class="credits-rail-star-haze">
          <span class="credits-rail-star-light">
            <GlowSpin />
          </span>
        </span>
        <span class="credits-rail-star-light" />
      </span>
      {props.label}
      <span class="credits-rail-glow" aria-hidden="true">
        <span class="credits-rail-glow-haze">
          <GlowSpin />
        </span>
        <span class="credits-rail-glow-ring">
          <GlowSpin />
        </span>
        <span class="credits-rail-glow-fill" />
      </span>
    </Button>
  );
}
