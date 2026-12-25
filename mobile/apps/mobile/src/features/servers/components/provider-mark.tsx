import { providerLogoShape } from "@openbot/brand/provider-logo-shape";
import type { AgentProviderId } from "@openbot/contracts/ipc";
import { useThemeColor } from "heroui-native/hooks";
import { Image } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useCSSVariable } from "uniwind";

function useProviderColor(provider: AgentProviderId): string {
  const foreground = String(useThemeColor("foreground"));
  const [claude, gemini] = useCSSVariable(["--openbot-provider-claude", "--openbot-provider-antigravity"]);
  if (provider === "claude" && claude) return String(claude);
  if (provider === "antigravity" && gemini) return String(gemini);
  return foreground;
}

const DANI_MARK = require("../../../../assets/icons/dani-mark.png");

export function ProviderMark({ provider, size }: { provider: AgentProviderId; size: number }) {
  const color = useProviderColor(provider);
  if (provider === "dani") {
    return <Image source={DANI_MARK} style={{ width: size, height: size }} accessibilityElementsHidden />;
  }
  const shape = providerLogoShape(provider);
  return (
    <Svg width={size} height={size} viewBox={shape.viewBox} accessibilityElementsHidden importantForAccessibility="no">
      {shape.paths.map((path) => (
        <Path
          key={path.d}
          d={path.d}
          fill={color}
          opacity={path.opacity}
          fillRule={path.evenOdd ? "evenodd" : "nonzero"}
        />
      ))}
    </Svg>
  );
}
