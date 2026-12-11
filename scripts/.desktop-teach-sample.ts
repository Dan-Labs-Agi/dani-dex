import { connect } from "node:net";
import { DesktopTeachRecorder } from "../src/main/desktop-teach-recorder";

const socketPath = process.argv[2] ?? "";
const seconds = Number(process.argv[3] ?? "20");

function call(tool: string, args: Record<string, unknown>): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const socket = connect(socketPath);
    let buffer = "";
    socket.setEncoding("utf8");
    socket.on("connect", () =>
      socket.write(`${JSON.stringify({ method: "call", name: tool, args, session_id: "desktop-teach-sample", client_kind: "cli" })}\n`),
    );
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      const index = buffer.indexOf("\n");
      if (index < 0) return;
      socket.destroy();
      const parsed = JSON.parse(buffer.slice(0, index)) as { ok?: boolean; error?: string; result?: { structuredContent?: unknown } };
      if (parsed.ok !== true) {
        reject(new Error(String(parsed.error)));
        return;
      }
      resolve(parsed.result?.structuredContent ?? null);
    });
    socket.on("error", reject);
  });
}

const recorder = new DesktopTeachRecorder({ call, ownPid: process.pid });
recorder.start();
setTimeout(() => {
  process.stdout.write(JSON.stringify(recorder.stop(true)));
  process.exit(0);
}, seconds * 1000);
