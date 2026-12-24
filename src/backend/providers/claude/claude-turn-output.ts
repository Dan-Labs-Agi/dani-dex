import { randomUUID } from "node:crypto";
import { startsNoUpdateAnswer } from "../../agent/routines/routine-quiet-runs";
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
  #itemId: string;
  #narrationCount = 0;
  #text = "";
  #shownText = "";
  #cutText = "";
  #publishedText = "";
  #lastNarration: { id: string; text: string } | null = null;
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
    this.#itemId = `${options.turnId}:assistant`;
  }

  get hasText(): boolean {
    return this.#seenText().length > 0;
  }

  startMessage(): void {
    const confirmedText = this.#confirmedText();
    if (this.#seenText().length <= confirmedText.length || !confirmedText.startsWith(this.#publishedText)) return;
    this.#text = this.#confirmedOpenText();
    this.#cutText = this.#shownText;
  }

  streamText(delta: string): void {
    this.#text += delta;
    this.#settleCutText(this.#text);
    this.#showText();
  }

  appendText(text: string): void {
    this.#text += text;
    this.#settleCutText(this.#text);
  }

  confirmText(messageUuid: string, text: string): void {
    if (!this.#confirmedTexts.has(messageUuid)) this.#settleCutText(`${this.#confirmedOpenText()}${text}`);
    this.#confirmedTexts.set(messageUuid, text);
    this.reconcileText();
  }

  reconcileText(): void {
    const completeText = this.#confirmedText();
    if (this.#seenText().startsWith(completeText)) return;
    if (completeText.startsWith(this.#publishedText)) {
      this.#text = completeText.slice(this.#publishedText.length);
      return;
    }
    this.#correctNarration(completeText);
  }

  closeNarration(): void {
    if (this.#text.length < this.#cutText.length) this.#keepUnconfirmedText();
    if (!this.#text) return;
    const text = this.#text;
    const id = this.#itemId;
    this.#emitItem("item/completed", { id, phase: "commentary", text });
    this.#lastNarration = { id, text };
    this.#narrationCount += 1;
    this.#itemId = `${this.#turnId}:assistant:${this.#narrationCount}`;
    this.#publishedText += text;
    this.#text = "";
    this.#shownText = "";
    this.#cutText = "";
  }

  closeInterruptedText(): void {
    this.#keepUnconfirmedText();
    this.closeNarration();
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
    const text = this.#text.length < this.#cutText.length ? this.#cutText : this.#text;
    this.#emitItem("item/completed", { id: this.#itemId, text });
  }

  #seenText(): string {
    return `${this.#publishedText}${this.#text}`;
  }

  #confirmedText(): string {
    return [...this.#confirmedTexts.values()].join("");
  }

  #confirmedOpenText(): string {
    return this.#confirmedText().slice(this.#publishedText.length);
  }

  #settleCutText(text: string): void {
    const cutText = this.#cutText;
    if (cutText.startsWith(text)) return;
    this.#cutText = "";
    if (text.startsWith(cutText)) return;
    const newText = text.slice(this.#confirmedOpenText().length);
    this.#text = cutText;
    this.closeInterruptedText();
    this.#text = newText;
  }

  #showText(): void {
    const text = this.#text;
    const shown = this.#shownText;
    if (text.length <= shown.length || !text.startsWith(shown)) return;
    if (!shown) {
      if (startsNoUpdateAnswer(text) || !/[\p{L}\p{N}]/u.test(text)) return;
      this.#emitItem("item/started", { id: this.#itemId });
    }
    this.#emitDelta(this.#itemId, text.slice(shown.length));
    this.#shownText = text;
  }

  #keepUnconfirmedText(): void {
    if (this.#text.length < this.#cutText.length) this.#text = this.#cutText;
    this.#cutText = "";
    const seenText = this.#seenText();
    const confirmedText = this.#confirmedText();
    if (seenText.startsWith(confirmedText))
      this.#confirmedTexts.set(randomUUID(), seenText.slice(confirmedText.length));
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
    this.#emitItem("item/completed", { id: last.id, phase: "commentary", text: corrected });
  }

  #setThinkingBlock(key: string, text: string, streamed: boolean): void {
    if (!text || this.#thinkingBlocks.get(key) === text) return;
    const begins = !this.#thinkingBlocks.has(key);
    if (streamed && begins && this.#text) this.closeNarration();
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
