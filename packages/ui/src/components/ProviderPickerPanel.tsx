import { Popover } from "@dani-dex/ui";
import { omit, Show } from "solid-js";

type ProviderPickerPanelProps = Parameters<typeof Popover.Content<"div">>[0] & { portaled: boolean };

export function ProviderPickerPanel(props: ProviderPickerPanelProps) {
  const content = omit(props, "portaled");
  return (
    <Show when={props.portaled} fallback={<Popover.Content {...content} />}>
      <Popover.Portal>
        <Popover.Content {...content} />
      </Popover.Portal>
    </Show>
  );
}
