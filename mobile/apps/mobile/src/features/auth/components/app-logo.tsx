import { Image } from "expo-image";
import { Pressable } from "react-native";

import { type AppLogoAnimation } from "@/features/auth/components/use-app-logo-motion";
import { useText } from "@/shared/lib/text";

export interface AppLogoProps {
  animation?: AppLogoAnimation;
  interactive?: boolean;
  size?: number;
}

const markAsset = require("../../../../assets/icons/dani-mark.png");

/** The Dani Dex mark. The same picture as the app icon. */
export function AppLogo({ interactive = false, size = 240 }: AppLogoProps) {
  const { t } = useText();
  const logo = (
    <Image
      source={markAsset}
      style={{ height: size, width: size }}
      contentFit="contain"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
  if (!interactive) return logo;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("mobile.auth.logo.animate")}
      accessibilityHint={t("mobile.auth.logo.animateHint")}
    >
      {logo}
    </Pressable>
  );
}
