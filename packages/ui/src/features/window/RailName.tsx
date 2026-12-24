import type { JSX } from "@solidjs/web";

export function RailName(props: { children: JSX.Element }) {
  return (
    <span class="window-rail-name" dir="auto" aria-hidden="true">
      {props.children}
    </span>
  );
}
