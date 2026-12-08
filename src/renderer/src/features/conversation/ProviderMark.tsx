import type { ImportProvider } from "./context-import";
import chatgptMark from "./marks/chatgpt.svg";
import claudeMark from "./marks/claude.png";
import grokMark from "./marks/grok.svg";
import instinctMark from "./marks/instinct.png";

/**
 * Source labels only. Each mark is the source's own published icon, shown so the user can
 * recognise where the text comes from. It does not imply a partnership.
 * Claude: claude.ai apple-touch-icon. Instinct: instinct.com apple-touch-icon.
 * ChatGPT / Grok: OpenAI and xAI marks already shipped in packages/ui/src/assets/maker-logos.
 */
const MARKS: Record<ImportProvider, { src: string; tile: "photo" | "light" }> = {
  Instinct: { src: instinctMark, tile: "photo" },
  "Grok Bot": { src: grokMark, tile: "light" },
  ChatGPT: { src: chatgptMark, tile: "light" },
  Claude: { src: claudeMark, tile: "photo" },
};

export function ProviderMark(props: { name: ImportProvider }) {
  const mark = () => MARKS[props.name];
  return (
    <span class="context-import-mark" data-tile={mark().tile}>
      <img src={mark().src} alt={props.name} width="28" height="28" draggable={false} />
    </span>
  );
}
