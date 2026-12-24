import type { AppServerNotification } from "../../protocol";

export interface ClaudeTurnOutputOptions {
  threadId: string;
  turnId: string;
  emit(notification: AppServerNotification): void;
}

interface OutputItem {
  id: string;
  phase?: "commentary";
  text?: string;
}

export class ClaudeTurnOutput {
  readonly #threadId: string;
  readonly #turnId: string;
  readonly #emit: (notification: AppServerNotification) => void;
  readonly #reasoningItemId: string;
  #text = "";
  #seenText = "";
  #publishedText = "";
  #lastNarration: { id: string; text: string } | null = null;
  #narrationCount = 0;
  readonly #confirmedTexts = new Map<string, string>();
  #thinking = "";
  #thinkingStarted = false;
  #thinkingTail: string | null = null;
  readonly #thinkingBlocks = new Map<string, string>();
  readonly #thinkingSnapshots = new Set<string>();
  readonly #thinkingSnapshotCounts = new Map<string, number>();

  constructor(options: ClaudeTurnOutputOptions) {
    this.#threadId = options.threadId;
    this.#turnId = options.turnId;
    this.#emit = options.emit;
    this.#reasoningItemId = `${options.turnId}:reasoning`;
  }

  get hasText(): boolean {
    return this.#seenText.length > 0;
  }

  appendText(delta: string): void {
    this.#text += delta;
    this.#seenText += delta;
  }

  confirmText(messageUuid: string, text: string): void {
    this.#confirmedTexts.set(messageUuid, text);
    this.reconcileText();
  }

  reconcileText(): void {
    const completeText = [...this.#confirmedTexts.values()].join("");
    if (completeText.startsWith(this.#seenText)) {
      this.appendText(completeText.slice(this.#seenText.length));
      return;
    }
    if (completeText.length === 0) return;
    if (completeText.startsWith(this.#publishedText)) {
      this.#text = completeText.slice(this.#publishedText.length);
      this.#seenText = completeText;
      return;
    }
    this.#correctNarration(completeText);
  }

  closeNarration(): void {
    if (!this.#text) return;
    const text = this.#text;
    const id = `${this.#turnId}:narration:${this.#narrationCount}`;
    this.#emitItem("item/completed", { id, phase: "commentary", text });
    this.#lastNarration = { id, text };
    this.#narrationCount += 1;
    this.#publishedText += text;
    this.#text = "";
  }

  appendThinking(key: string, delta: string): void {
    if (!delta) return;
    const previous = this.#thinkingBlocks.get(key);
    if (previous && key === this.#thinkingTail) {
      this.#thinkingBlocks.set(key, `${previous}${delta}`);
      this.#emitThinking(delta);
      return;
    }
    this.#setThinkingBlock(key, `${previous ?? ""}${delta}`, true);
  }

  confirmThinking(messageUuid: string, messageId: string, blocks: readonly string[]): void {
    if (this.#thinkingSnapshots.has(messageUuid)) return;
    this.#thinkingSnapshots.add(messageUuid);
    for (const text of blocks) {
      const ordinal = this.#thinkingSnapshotCounts.get(messageId) ?? 0;
      this.#thinkingSnapshotCounts.set(messageId, ordinal + 1);
      this.#setThinkingBlock(`${messageId}:thinking:${ordinal}`, text, false);
    }
  }

  finish(): void {
    if (this.#thinkingStarted)
      this.#emitItem("item/completed", { id: this.#reasoningItemId, phase: "commentary", text: this.#thinking });
    this.#emitItem("item/completed", { id: `${this.#turnId}:assistant`, text: this.#text });
  }

  #correctNarration(completeText: string): void {
    const last = this.#lastNarration;
    if (!last) return;
    const prefix = this.#publishedText.slice(0, this.#publishedText.length - last.text.length);
    if (!completeText.startsWith(prefix)) return;
    const heldBack = this.#text.length > 0 && completeText.endsWith(this.#text) ? this.#text.length : 0;
    const corrected = completeText.slice(prefix.length, completeText.length - heldBack);
    if (!corrected || corrected === last.text) return;
    last.text = corrected;
    this.#publishedText = `${prefix}${corrected}`;
    this.#text = completeText.slice(prefix.length + corrected.length);
    this.#seenText = completeText;
    this.#emitItem("item/completed", { id: last.id, phase: "commentary", text: corrected });
  }

  #setThinkingBlock(key: string, text: string, streamed: boolean): void {
    if (!text || this.#thinkingBlocks.get(key) === text) return;
    const begins = !this.#thinkingBlocks.has(key);
    if (streamed && begins) this.closeNarration();
    this.#thinkingBlocks.set(key, text);
    if (begins) this.#thinkingTail = key;
    const thinking = [...this.#thinkingBlocks.values()].join("\n");
    if (thinking.startsWith(this.#thinking)) this.#emitThinking(thinking.slice(this.#thinking.length));
    else this.#thinking = thinking;
  }

  #emitThinking(delta: string): void {
    if (!delta) return;
    if (!this.#thinkingStarted) {
      this.#thinkingStarted = true;
      this.#emitItem("item/started", { id: this.#reasoningItemId, phase: "commentary" });
    }
    this.#thinking += delta;
    this.#emitDelta(this.#reasoningItemId, delta);
  }

  #emitItem(method: "item/started" | "item/completed", item: OutputItem): void {
    this.#emit({
      method,
      params: { threadId: this.#threadId, turnId: this.#turnId, item: { ...item, type: "agentMessage" } },
    });
  }

  #emitDelta(itemId: string, delta: string): void {
    this.#emit({
      method: "item/agentMessage/delta",
      params: { threadId: this.#threadId, turnId: this.#turnId, itemId, delta },
    });
  }
}
