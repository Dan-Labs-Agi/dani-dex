import { openDash } from "./android";
import { randomUUID } from "./host-shims";
import { typedSession } from "./session";

export interface ChatPhone {
  send(message: string): void;
  activate(): void;
  dispatch(method: string, params: Record<string, unknown>): Promise<boolean>;
  /** The session is over. `failure` is what the service said, if it said anything. */
  close(failed: boolean, denied: boolean, reason: string): void;
}

export interface ChatMessage {
  type: "start" | "event" | "frame" | "interrupt";
  value: string | null;
}

/**
 * Runs ChatGPT's command protocol on the phone. The network and the screen stay native: only frame
 * metadata, the data channel's text and validated commands come through here. Without a `task`, the
 * owner's speech is the task. `ink`: the phone can show the drawings of the model.
 */
export function createChatHost(phone: ChatPhone, task: string | null = null, ink = true) {
  let stream: Awaited<ReturnType<typeof openDash>> | undefined;
  let session: ReturnType<typeof typedSession> | undefined;
  let picture: object | undefined;
  let closed = false;

  const finish = (error?: unknown) => {
    if (closed) return;
    closed = true;
    const { code, reason } = (error ?? {}) as { code?: string; reason?: unknown };
    phone.close(Boolean(error), code === "SKYDIVE_ACCESS", typeof reason === "string" ? reason : "");
  };

  const call = async (_name: string, { method, params }: { method: string; params: Record<string, unknown> }) => {
    if (method === "skydive_frame") return picture;
    if (method === "skydive_key_frame" || method === "skydive_stop") return true;
    if (method === "skydive_open")
      return {
        app: "phone",
        stream_id: randomUUID(),
        cursor: true,
        foreground: true,
        live_voice: task === null,
        ink,
      };
    return phone.dispatch(method, params);
  };

  async function start(id: string): Promise<void> {
    stream = await openDash("phone", call, undefined, { sessionId: randomUUID() }, finish);
    const opened = stream;
    session = typedSession({
      voice: task === null,
      ...(task === null ? {} : { instruction: task }),
      send: (event) => phone.send(JSON.stringify(event)),
      ready: () => phone.activate(),
      close: finish,
      redirect: (options) => opened.redirect(options),
      linkChanged: () => opened.redirect({ forgetPictures: true }),
      commands: opened.receive,
      onLabel: (text, stamp) => opened.announce(text, stamp),
    });
    session.answer({ session: { id }, transport: { type: "webrtc", sdp: "native" } });
  }

  // Messages that arrive while the stream is still opening wait for it.
  let opening: Promise<void> = Promise.resolve();

  return {
    receive({ type, value }: ChatMessage): void {
      const run = async () => {
        if (closed) return;
        if (type === "start") {
          opening = start(value ?? "");
          return opening;
        }
        await opening;
        if (type === "frame") {
          picture = { ...JSON.parse(value ?? "{}"), mimeType: "video/avc", data: true };
          await stream?.next({ video: true });
        } else if (type === "event") await session?.receive(value ?? "");
        else stream?.redirect({ forgetPictures: true });
      };
      run().catch(finish);
    },
    close(): void {
      closed = true;
      session?.stop();
      void stream?.stop().catch(() => undefined);
    },
  };
}
