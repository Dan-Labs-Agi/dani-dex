import type { AppTextKey } from "@dani-dex/i18n";
import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, createSignal, For, untrack } from "solid-js";
import { useAmbientMotion } from "./ambient-motion";
import { rendererDuration } from "./features/conversation/activity-timing";
import { observeOnScreen } from "./on-screen";
import { useText } from "./text";
import { cx } from "./utils";

export type ActivityIconKind =
  | "think"
  | "read"
  | "search"
  | "run"
  | "edit"
  | "web"
  | "app"
  | "helper"
  | "plan"
  | "schedule"
  | "memory"
  | "skill"
  | "picture"
  | "voice"
  | "queued"
  | "steer"
  | "wait"
  | "done"
  | "failed";

export const ACTIVITY_ICON_WORDS = {
  think: "chat.work.think",
  read: "chat.work.read",
  search: "chat.work.search",
  run: "chat.work.run",
  edit: "chat.work.edit",
  web: "chat.work.web",
  app: "chat.work.app",
  helper: "chat.work.helper",
  plan: "chat.work.plan",
  schedule: "chat.work.schedule",
  memory: "chat.work.memory",
  skill: "chat.work.skill",
  picture: "chat.work.picture",
  voice: "conversation.sidePanel.pane.voice",
  queued: "chat.marker.status.queued",
  steer: "chat.row.givenToAgent",
  wait: "chat.work.wait",
  done: "chat.work.done",
  failed: "chat.work.failed",
} as const satisfies Record<ActivityIconKind, AppTextKey>;

const DRAWINGS: Record<ActivityIconKind, () => JSX.Element> = {
  think: () => (
    <path
      data-part="spark"
      d="M8 1.9c.55 3.7 2.4 5.55 6.1 6.1-3.7.55-5.55 2.4-6.1 6.1-.55-3.7-2.4-5.55-6.1-6.1 3.7-.55 5.55-2.4 6.1-6.1z"
    />
  ),
  read: () => (
    <>
      <path d="M9.3 1.9H4.6a1.3 1.3 0 0 0-1.3 1.3v9.6a1.3 1.3 0 0 0 1.3 1.3h6.8a1.3 1.3 0 0 0 1.3-1.3V5.3zM9.3 1.9v3.4h3.4" />
      <path data-part="line-1" pathLength="1" d="M5.7 7.4h3" />
      <path data-part="line-2" pathLength="1" d="M5.7 9.5h4.6" />
      <path data-part="line-3" pathLength="1" d="M5.7 11.7h3.6" />
    </>
  ),
  search: () => (
    <g data-part="glass">
      <circle cx="7" cy="7" r="4.3" />
      <path d="M10.2 10.2l3.5 3.5" />
    </g>
  ),
  run: () => (
    <>
      <path d="M2.5 3.5l3.8 4-3.8 4" />
      <path data-part="output" pathLength="1" d="M2.5 13.5h11" />
      <path data-part="cursor" d="M12 5.2v5.4" />
    </>
  ),
  edit: () => (
    <>
      <path data-part="pen" d="M6.4 11.3l.5-2.7 5.1-5.1a1.55 1.55 0 0 1 2.2 2.2l-5.1 5.1z" />
      <path data-part="ink" pathLength="1" d="M1.9 13.5h5.4" />
    </>
  ),
  web: () => (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M2 8h12" />
      <path data-part="meridian-1" d="M8 2a6 6 0 0 1 0 12" />
      <path data-part="meridian-2" d="M8 2a6 6 0 0 1 0 12" />
    </>
  ),
  app: () => (
    <>
      <g data-part="plug">
        <path d="M5.5 1.5v4M10.5 1.5v4M8 11.5v3.2" />
        <path data-fill="" d="M3.6 6.1h8.8v.9a4.4 4.4 0 0 1-8.8 0z" />
      </g>
      <path data-part="wall" d="M2.5 1.5h11" />
    </>
  ),
  helper: () => (
    <>
      <circle cx="2.9" cy="12.4" r="1.9" />
      <circle cx="13.1" cy="12.4" r="1.9" />
      <path data-part="given" d="M2.9 12.4v.01" />
      <path data-part="taken" d="M13.1 12.4v.01" />
      <path data-part="throw" pathLength="1" d="M3 7.8a5 5 0 0 1 10 0" />
      <path data-part="arrow" d="M10.6 5.8L13 8.2l2.4-2.4" />
    </>
  ),
  plan: () => (
    <>
      <path data-part="tick" pathLength="1" d="M2 3.9l1.4 1.4 2.4-2.8" />
      <path data-part="line-1" pathLength="1" d="M8 3.9h6" />
      <path data-part="line-2" pathLength="1" d="M8 8.3h6" />
      <path data-part="line-3" pathLength="1" d="M8 12.7h4" />
      <path data-part="dots" d="M3.8 8.3v.01M3.8 12.7v.01" />
    </>
  ),
  schedule: () => (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 8l2.5 1.5" />
      <path data-part="hand" d="M8 8V4.3" />
    </>
  ),
  memory: () => (
    <>
      <path d="M4 4.2h8M5.6 2.1h4.8" />
      <path
        data-part="card"
        d="M3.6 6.4h8.8a1.1 1.1 0 0 1 1.1 1.1v5.2a1.1 1.1 0 0 1-1.1 1.1H3.6a1.1 1.1 0 0 1-1.1-1.1V7.5a1.1 1.1 0 0 1 1.1-1.1zM5.3 9h5.4M5.3 11.3h2.6"
      />
    </>
  ),
  skill: () => (
    <path
      data-part="piece"
      d="M3.2 4.6h2.1a1.75 1.75 0 1 1 3.4 0h2.1a.8.8 0 0 1 .8.8v2.1a1.75 1.75 0 1 1 0 3.4v2.1a.8.8 0 0 1-.8.8H3.2a.8.8 0 0 1-.8-.8V5.4a.8.8 0 0 1 .8-.8z"
    />
  ),
  picture: () => (
    <>
      <path d="M3.3 2.8h9.4A1.3 1.3 0 0 1 14 4.1v7.8a1.3 1.3 0 0 1-1.3 1.3H3.3A1.3 1.3 0 0 1 2 11.9V4.1a1.3 1.3 0 0 1 1.3-1.3z" />
      <circle data-part="sun" cx="5.6" cy="6.1" r="1.1" />
      <path data-part="hill" pathLength="1" d="M4.3 13.2l5.2-5 4.5 4.1" />
    </>
  ),
  voice: () => (
    <>
      <path data-part="wave-1" d="M8 2.6v10.8" />
      <path data-part="wave-2" d="M5.2 5v6M10.8 5v6" />
      <path data-part="wave-3" d="M2.4 6.9v2.2M13.6 6.9v2.2" />
    </>
  ),
  queued: () => (
    <>
      <path d="M2 8.4v4a1.3 1.3 0 0 0 1.3 1.3h9.4a1.3 1.3 0 0 0 1.3-1.3v-4" />
      <path
        data-part="note"
        d="M6 2.3h4a1 1 0 0 1 1 1v6.2a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3.3a1 1 0 0 1 1-1zM7.2 5h1.6M7.2 7.4h1.6"
      />
    </>
  ),
  steer: () => (
    <>
      <path d="M2 11.6h2.8" />
      <path data-part="bend" pathLength="1" d="M4.2 2.6v3.6a5.4 5.4 0 0 0 5.4 5.4h4" />
      <path data-part="tip" d="M11 9l2.6 2.6L11 14.2" />
    </>
  ),
  wait: () => (
    <g data-part="bell">
      <path d="M8 2.2a3.9 3.9 0 0 0-3.9 3.9c0 3-1.4 3.9-1.4 5h10.6c0-1.1-1.4-2-1.4-5A3.9 3.9 0 0 0 8 2.2z" />
      <path d="M6.7 13.4a1.4 1.4 0 0 0 2.6 0" />
    </g>
  ),
  done: () => <path data-part="check" pathLength="1" d="M3.2 8.5l3.2 3.1 6.4-7" />,
  failed: () => (
    <g data-part="sign">
      <path d="M7.1 2.9L1.9 11.9a1 1 0 0 0 .9 1.5h10.4a1 1 0 0 0 .9-1.5L8.9 2.9a1 1 0 0 0-1.8 0z" />
      <path data-part="mark" d="M8 6.4v2.9M8 11.4v.01" />
    </g>
  ),
};

function pose(part: Element) {
  const { transform, opacity, strokeDashoffset } = getComputedStyle(part);
  return { transform, opacity, strokeDashoffset };
}

function settle(icon: HTMLElement): void {
  if (icon.dataset.state === "rest") return;
  const parts = [...icon.querySelectorAll("[data-part]")];
  const moving = parts.map(pose);
  const duration = rendererDuration("--dani-duration-slow", 200);
  icon.dataset.state = "rest";
  for (const [index, part] of parts.entries()) {
    const from = moving[index];
    const to = pose(part);
    if (!from || JSON.stringify(from) === JSON.stringify(to)) continue;
    part.animate([from, to], { duration, easing: "ease-out" });
  }
}

export function ActivityIcon(props: {
  kind: ActivityIconKind;
  state?: "run" | "once" | "rest" | undefined;
  size?: 16 | 20 | undefined;
  class?: string | undefined;
}): JSX.Element {
  const { t } = useText();
  const ambientMotion = useAmbientMotion();
  const [onScreen, setOnScreen] = createSignal(true);
  const [faces, setFaces] = createSignal<readonly { kind: ActivityIconKind; enters: boolean }[]>([
    { kind: untrack(() => props.kind), enters: false },
  ]);
  const wantedState = createMemo(() => props.state ?? "run");
  let icon: HTMLSpanElement | undefined;
  createEffect(
    () => props.kind,
    (kind) => {
      setFaces((current) => {
        const last = current.at(-1);
        return !last || last.kind === kind ? current : [last, { kind, enters: true }];
      });
    },
  );
  createEffect(wantedState, (state) => {
    if (!icon) return;
    if (state === "rest") {
      settle(icon);
      return;
    }
    icon.dataset.state = state;
    return observeOnScreen(icon, setOnScreen);
  });
  return (
    <span
      ref={icon}
      class={cx("activity-icon", props.class)}
      data-size={props.size ?? 16}
      data-state={untrack(wantedState)}
      data-still={ambientMotion() && onScreen() ? undefined : ""}
      aria-hidden="true"
    >
      <For each={faces()}>
        {(face) => (
          <span
            class="activity-icon-face"
            data-kind={face.kind}
            data-enters={face.enters ? "" : undefined}
            data-leaves={faces().at(-1) === face ? undefined : ""}
            onAnimationEnd={(event) => {
              if (event.target === event.currentTarget)
                setFaces((current) => (current.at(-1) === face ? current : current.slice(-1)));
            }}
          >
            <svg
              viewBox="0 0 16 16"
              onAnimationEnd={() => {
                if (icon?.dataset.state === "once") icon.dataset.state = "rest";
              }}
            >
              <title>{t(ACTIVITY_ICON_WORDS[face.kind])}</title>
              {DRAWINGS[face.kind]()}
            </svg>
          </span>
        )}
      </For>
    </span>
  );
}
