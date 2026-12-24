import assert from "node:assert/strict";
import type { AgentEvent } from "@dani-dex/contracts/ipc";

export interface ShownMessage {
  id: string;
  turnId: string | undefined;
  text: string;
  itemType: string | undefined;
  status: string;
}

export class ChatWindow {
  readonly messages = new Map<string, ShownMessage>();
  readonly texts = new Map<string, string[]>();
  readonly vanished: string[] = [];
  readonly #screens: string[] = [];
  readonly #agentId: string;
  #revision = -1;

  constructor(agentId: string) {
    this.#agentId = agentId;
  }

  apply(event: AgentEvent): void {
    this.#read(event);
    this.#screens.push([...this.messages.values()].map((message) => message.text).join("\n"));
  }

  #read(event: AgentEvent): void {
    if (event.type === "conversation" && event.snapshot.agentId === this.#agentId) {
      if (event.snapshot.revision < this.#revision) return;
      this.#revision = event.snapshot.revision;
      const shown = new Set(event.snapshot.messages.map((message) => message.id));
      for (const [id, message] of this.messages) {
        if (shown.has(id)) continue;
        if (message.text.trim()) this.vanished.push(message.text);
        this.messages.delete(id);
      }
      for (const message of event.snapshot.messages)
        if (message.author === "assistant")
          this.#show({
            id: message.id,
            turnId: message.turnId,
            text: message.text,
            itemType: message.itemType,
            status: message.status,
          });
    } else if (event.type === "conversation-delta" && event.agentId === this.#agentId) {
      if (event.revision <= this.#revision) return;
      this.#revision = event.revision;
      const message = this.messages.get(event.messageId);
      this.#show({
        id: event.messageId,
        turnId: event.turnId,
        text: `${message?.text ?? ""}${event.delta}`,
        itemType: message?.itemType,
        status: "streaming",
      });
    }
  }

  find(text: string): ShownMessage | undefined {
    return [...this.messages.values()].findLast((message) => message.text === text);
  }

  mostCopies(text: string): number {
    return Math.max(0, ...this.#screens.map((screen) => screen.split(text).length - 1));
  }

  #show(message: ShownMessage): void {
    const before = this.messages.get(message.id)?.text ?? "";
    if (!message.text.startsWith(before)) this.vanished.push(before);
    this.messages.set(message.id, message);
    const texts = this.texts.get(message.id) ?? [];
    if (texts.at(-1) !== message.text) texts.push(message.text);
    this.texts.set(message.id, texts);
  }
}

export function assertOnlyGrows(label: string, texts: readonly string[]): void {
  for (const [index, text] of texts.entries())
    assert.ok(text.startsWith(texts[index - 1] ?? ""), `${label}: the text only grows: ${JSON.stringify(texts)}`);
}
