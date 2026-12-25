import { Canvas, ColorMatrix, Image as SkiaImage, useImage } from "@shopify/react-native-skia";
import { Image } from "expo-image";
import { memo, useMemo } from "react";
import { characterFor, characterTurn, hueRotateMatrix, isChiefSeed } from "@/features/agents/model/character-faces";

const CHIEF_ART = require("../../../../assets/chief/dani-chief.webp");

// The Dani Dex character for a seed, turned to the chosen colour the same way the desktop app does it.
export const CharacterImage = memo(function CharacterImage({
  seed,
  hue,
  color,
  size,
  chief = false,
  opacity = 1,
}: {
  seed: string;
  hue: number | null;
  color: string | null;
  size: number;
  chief?: boolean;
  opacity?: number;
}) {
  const king = chief || isChiefSeed(seed);
  const character = characterFor(seed);
  const turn = king ? null : characterTurn(seed, hue, color);
  const image = useImage(character.art);
  const matrix = useMemo(() => (turn === null ? null : hueRotateMatrix(turn)), [turn]);
  if (king) {
    return (
      <Image
        source={CHIEF_ART}
        contentFit="contain"
        style={{ width: size, height: size, opacity }}
        accessibilityLabel="Chief"
      />
    );
  }
  if (matrix === null || !image) {
    return (
      <Image
        source={character.art}
        contentFit="contain"
        style={{ width: size, height: size, opacity }}
        accessibilityLabel="Agent"
      />
    );
  }
  return (
    <Canvas style={{ width: size, height: size, opacity }} accessibilityLabel="Agent">
      <SkiaImage image={image} x={0} y={0} width={size} height={size} fit="contain">
        <ColorMatrix matrix={matrix} />
      </SkiaImage>
    </Canvas>
  );
});
