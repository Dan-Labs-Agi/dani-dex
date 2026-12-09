import { buttonVariants, ItemGroup, SettingsSection, Text } from "@openbot/ui";
import { For, Show } from "solid-js";
import { useText } from "../../text";

export const FREE_ROUTE_SOURCE_CHOICES = ["auto", "opencode", "kilocode"] as const;
export type FreeRouteSourceChoice = (typeof FREE_ROUTE_SOURCE_CHOICES)[number];
const HEADER_PREFIX = "x-dani-free-source-";

/** Reads the saved choice from the endpoint's header names (values are never shown to the app). */
export function freeRouteSourceOf(headerNames: readonly string[] | undefined): FreeRouteSourceChoice {
  const name = headerNames?.find((header) => header.toLowerCase().startsWith(HEADER_PREFIX));
  const source = name?.slice(HEADER_PREFIX.length).toLowerCase();
  return source === "opencode" || source === "kilocode" ? source : "auto";
}

export function freeRouteHeaderInputs(source: FreeRouteSourceChoice): { name: string; value: string | null }[] {
  return source === "auto" ? [] : [{ name: `${HEADER_PREFIX}${source}`, value: "1" }];
}

interface FreeRouteSourceSettingProps {
  value: FreeRouteSourceChoice;
  onChange: (value: FreeRouteSourceChoice) => void;
  busy?: boolean | undefined;
  error?: string | null | undefined;
}

export function FreeRouteSourceSetting(props: FreeRouteSourceSettingProps) {
  const { t } = useText();
  const label = (choice: FreeRouteSourceChoice) =>
    choice === "auto"
      ? t("customProvider.freeRoute.auto")
      : choice === "opencode"
        ? t("customProvider.freeRoute.opencode")
        : t("customProvider.freeRoute.kilocode");
  return (
    <SettingsSection
      title={t("customProvider.freeRoute.title")}
      description={t("customProvider.freeRoute.description")}
    >
      <ItemGroup class="settings-modal-card">
        <div role="radiogroup" aria-label={t("customProvider.freeRoute.title")}>
          <For each={FREE_ROUTE_SOURCE_CHOICES}>
            {(choice) => (
              <button
                type="button"
                class={buttonVariants({ variant: props.value === choice ? "default" : "outline", size: "xs" })}
                role="radio"
                aria-checked={props.value === choice ? "true" : "false"}
                disabled={props.busy === true}
                onClick={() => props.value !== choice && props.onChange(choice)}
              >
                {label(choice)}
              </button>
            )}
          </For>
        </div>
      </ItemGroup>
      <Show when={props.error}>
        {(message) => (
          <Text tone="danger" variant="caption" role="alert">
            {message()}
          </Text>
        )}
      </Show>
    </SettingsSection>
  );
}
