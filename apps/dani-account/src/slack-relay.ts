import type { DynamicRecord } from "@dani-dex/contracts/runtime-values";
import {
  SIGNAL_PROTOCOL_VERSION,
  type SignalServerMessage,
  SLACK_DELIVERY_RESPONSE_BYTES_LIMIT,
} from "@dani-dex/contracts/signal-protocol/messages";
import type { SlackRouteTeam } from "@dani-dex/contracts/signal-protocol/slack-route";

type SlackDelivery = Extract<SignalServerMessage, { type: "slack-delivery" }>;

interface SlackPeer {
  socket: WebSocket;
  hostId: string;
  epoch: number;
  teams: SlackRouteTeam[];
}

const MAX_PENDING = 64;
const DEADLINE_MS = 2_000;

export class SlackRelay {
  #peer: SlackPeer | null = null;
  readonly #pending = new Map<string, (response: Response) => void>();

  connect(peer: SlackPeer): void {
    const previous = this.#peer;
    if (previous) {
      this.disconnect(previous.socket);
      previous.socket.close(1000, "replaced");
    }
    this.#peer = peer;
  }

  /** Whether this socket is the peer the relay is already using, so a wake from hibernation can re-attach safely. */
  has(socket: WebSocket): boolean {
    return this.#peer?.socket === socket;
  }

  disconnect(socket: WebSocket): void {
    if (this.#peer?.socket !== socket) return;
    this.#peer = null;
    for (const finish of this.#pending.values()) finish(new Response(null, { status: 503 }));
  }

  receive(socket: WebSocket, message: DynamicRecord): void {
    if (
      this.#peer?.socket !== socket ||
      message.type !== "slack-delivery-result" ||
      message.version !== SIGNAL_PROTOCOL_VERSION ||
      typeof message.requestId !== "string"
    )
      return;
    const { status, contentType, body } = message;
    if (status !== 200 && status !== 400 && status !== 401 && status !== 404 && status !== 503) return;
    const finish = this.#pending.get(message.requestId);
    if (!finish) return;
    if (
      (contentType === "application/json" || contentType === "text/plain") &&
      typeof body === "string" &&
      new TextEncoder().encode(body).byteLength <= SLACK_DELIVERY_RESPONSE_BYTES_LIMIT
    ) {
      finish(new Response(body, { status, headers: { "Content-Type": contentType, "Cache-Control": "no-store" } }));
    } else finish(new Response(null, { status, headers: { "Cache-Control": "no-store" } }));
  }

  async deliver(request: Request, url: URL): Promise<Response> {
    const peer = this.#peer;
    const host = url.searchParams.get("host");
    const teamId = url.searchParams.get("team");
    const app = url.searchParams.get("app");
    const linkedAt = url.searchParams.get("linkedAt");
    const kind = url.searchParams.get("kind");
    if (
      !peer ||
      peer.hostId !== host ||
      String(peer.epoch) !== url.searchParams.get("epoch") ||
      !teamId ||
      (kind !== "events" && kind !== "interactivity") ||
      !peer.teams.some((team) => team.id === teamId && team.appId === app && String(team.linkedAt) === linkedAt)
    ) {
      return new Response(null, { status: 503 });
    }
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (this.#peer !== peer || this.#pending.size >= MAX_PENDING) return new Response(null, { status: 503 });
    let raw = "";
    for (const byte of bytes) raw += String.fromCharCode(byte);
    const retry = url.searchParams.get("retry");
    const message: SlackDelivery = {
      type: "slack-delivery",
      version: SIGNAL_PROTOCOL_VERSION,
      requestId: crypto.randomUUID(),
      teamId,
      kind,
      bodyBase64: btoa(raw),
      retryNum: retry === null ? null : Number(retry),
      retryReason: url.searchParams.get("reason"),
    };
    return new Promise((resolve) => {
      const finish = (response: Response) => {
        clearTimeout(timer);
        this.#pending.delete(message.requestId);
        resolve(response);
      };
      const timer = setTimeout(() => finish(new Response(null, { status: 503 })), DEADLINE_MS);
      this.#pending.set(message.requestId, finish);
      try {
        peer.socket.send(JSON.stringify(message));
      } catch {
        finish(new Response(null, { status: 503 }));
      }
    });
  }
}
