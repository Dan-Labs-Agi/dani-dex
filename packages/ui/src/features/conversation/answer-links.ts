import { createContext } from "solid-js";
import type { AgentMessage } from "../../data";

export type MessageLinkLook = "plain" | "chip" | "words";

export const MessageLinkLookContext = createContext<() => MessageLinkLook>(() => "plain");

export function isAnswer(message: Pick<AgentMessage, "author" | "kind" | "itemType" | "exchange">): boolean {
  return (
    message.author === "agent" &&
    (message.kind ?? "text") === "text" &&
    message.itemType !== "commentary" &&
    !message.exchange
  );
}

export interface WrittenAddress {
  scheme: string;
  host: string;
  path: string;
}

const ADDRESS = /^(https?:\/\/(?:www\.)?|www\.)?([^/?#]*)(.*)$/isu;

export function linkHost(url: string): string {
  return new URL(url).host.replace(/^www\./u, "");
}

export function linkPath(url: string): string {
  const { pathname, search, hash } = new URL(url);
  const path = `${pathname}${search}${hash}`;
  return path === "/" ? "" : path;
}

export function writtenAddress(text: string, url: string): WrittenAddress | null {
  const [, scheme = "", host = "", path = ""] = ADDRESS.exec(text.trim()) ?? [];
  if (host.toLowerCase() !== linkHost(url)) return null;
  return path === "" || linkPath(`https://${host}${path}`) === linkPath(url) ? { scheme, host, path } : null;
}
