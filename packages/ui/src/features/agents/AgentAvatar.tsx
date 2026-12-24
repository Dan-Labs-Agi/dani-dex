import type { AvatarMood } from "@dani-dex/brand/bloub-avatar-motion";
import type { AgentStepActivity, AvatarColor, AvatarHue } from "@dani-dex/contracts/ipc";
import type { ExpressionId } from "@norbert_bodziony/bloub";
import type { PlushTransition } from "@norbert_bodziony/bloub/plush";
import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, createSignal, onSettled, Show } from "solid-js";
import daniChief from "../../assets/plush/dani-chief.webp";
import type { AvatarMotion, SupportedAvatarSilhouetteId } from "../../bloub-avatar";
import type { AgentProfile } from "../../data";
import { observeOnScreen } from "../../on-screen";
import { cx } from "../../utils";
import { agentTargetHue } from "./agent-colour";
import { CHIEF_SEED, characterSpritesFor } from "./character-faces";

const MOTION_CLASS = { idle: "agent-avatar-motion-idle", hover: "agent-avatar-motion-hover" } as const;

function hashPhase(seed: string): number {
  let hash = 0;
  for (const char of seed) hash = (hash * 17 + char.charCodeAt(0)) >>> 0;
  return hash;
}

interface AgentAvatarProps {
  agent?: Pick<AgentProfile, "avatarSeed" | "avatarHue" | "avatarColor" | "avatarUrl"> | undefined;
  seed?: string | undefined;
  hue?: AvatarHue | null;
  color?: AvatarColor | null | undefined;
  url?: string | null | undefined;
  motion?: AvatarMotion;
  mood?: AvatarMood;
  animationOffset?: number;
  shape?: SupportedAvatarSilhouetteId;
  expression?: ExpressionId;
  transition?: PlushTransition;
  followPointer?: boolean;
  workingFaces?: boolean;
  activity?: AgentStepActivity | null | undefined;
  eyeScale?: number;
  class?: string;
  style?: Record<string, string>;
}

function CharacterAvatar(props: {
  class: string;
  style: Record<string, string> | undefined;
  mood: AvatarMood;
  children: JSX.Element;
}) {
  let avatar: HTMLSpanElement | undefined;
  const [onScreen, setOnScreen] = createSignal(false);
  onSettled(() => (avatar ? observeOnScreen(avatar, setOnScreen) : undefined));
  return (
    <span
      ref={avatar}
      class={[props.class, { "agent-avatar-on-screen": onScreen() }]}
      style={props.style}
      data-avatar="character"
      data-mood={props.mood}
      aria-hidden="true"
    >
      {props.children}
    </span>
  );
}

function CharacterFigure(props: {
  class: string;
  style: Record<string, string> | undefined;
  mood: AvatarMood;
  seed: string;
  tint: string;
}) {
  const sprites = createMemo(() => characterSpritesFor(props.seed));
  return (
    <CharacterAvatar class={props.class} style={props.style} mood={props.mood}>
      <span
        class={`agent-avatar-body ${sprites().bodyClass}`}
        style={{ "--avatar-phase": `${(hashPhase(props.seed) % 3000) / -1000}s`, "--avatar-tint": props.tint }}
      >
        <img class="agent-avatar-layer" src={sprites().body} alt="" draggable={false} />
        <Show when={sprites().blink}>
          {(blink) => <img class="agent-avatar-layer agent-avatar-blink" src={blink()} alt="" draggable={false} />}
        </Show>
        <Show when={sprites().happy}>
          {(happy) => <img class="agent-avatar-happy" src={happy()} alt="" draggable={false} />}
        </Show>
        <Show when={sprites().crown}>
          {(crown) => <img class="agent-avatar-layer agent-avatar-crown" src={crown()} alt="" draggable={false} />}
        </Show>
        <img class="agent-avatar-layer agent-avatar-arm" src={sprites().arm} alt="" draggable={false} />
      </span>
    </CharacterAvatar>
  );
}

export function ChiefCharacter(props: { class?: string; greeting?: boolean | undefined }) {
  const className = () =>
    cx("agent-avatar", MOTION_CLASS.hover, props.greeting && "agent-avatar-greeting", props.class);
  return <CharacterFigure class={className()} style={undefined} mood="idle" seed={CHIEF_SEED} tint="none" />;
}

export function AgentAvatar(props: AgentAvatarProps) {
  const seed = createMemo(() => props.seed ?? props.agent?.avatarSeed ?? "agent");
  const url = createMemo(() => (props.url !== undefined ? props.url : (props.agent?.avatarUrl ?? null)));
  const king = createMemo(() => {
    if (url()) return false;
    const value = seed();
    return value === CHIEF_SEED || value === "chief";
  });
  const image = createMemo(() => url() ?? (king() ? daniChief : null));
  const mood = (): AvatarMood => props.mood ?? "idle";
  const [imageFailed, setImageFailed] = createSignal(false);
  createEffect(
    () => image(),
    () => {
      setImageFailed(false);
    },
  );
  const targetHue = (): number | null =>
    agentTargetHue(
      seed(),
      props.hue ?? props.agent?.avatarHue ?? null,
      props.color ?? props.agent?.avatarColor ?? null,
    );
  const tint = () => {
    const target = targetHue();
    return target === null ? "none" : `hue-rotate(${Math.round(target - characterSpritesFor(seed()).hue)}deg)`;
  };
  const motionClass = () => MOTION_CLASS[props.motion === "idle" ? "idle" : "hover"];
  const className = () => `agent-avatar ${motionClass()} ${props.class ?? ""}`;

  return (
    <Show
      when={image() && !imageFailed()}
      fallback={<CharacterFigure class={className()} style={props.style} mood={mood()} seed={seed()} tint={tint()} />}
    >
      <span
        class={`${className()} agent-avatar-custom${king() ? " agent-avatar-king" : ""}`}
        style={props.style}
        data-avatar="image"
        data-mood={mood()}
        aria-hidden="true"
      >
        <img src={image() ?? ""} alt="" draggable={false} onError={() => setImageFailed(true)} />
      </span>
    </Show>
  );
}
