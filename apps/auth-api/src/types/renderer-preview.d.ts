declare module "@dani-dex/renderer-preview" {
  import type { JSX } from "@solidjs/web";

  export interface DaniDexPlaygroundProps {
    variant?: "default" | "landing";
    theme?: "dark" | "light";
  }

  export function DaniDexPlayground(props: DaniDexPlaygroundProps): JSX.Element;
}
