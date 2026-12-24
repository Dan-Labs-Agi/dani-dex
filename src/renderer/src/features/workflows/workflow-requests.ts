import type { ServerSummary, WorkflowSummary } from "@dani-dex/contracts/ipc";
import { WORKFLOWS_CAPABILITY } from "@dani-dex/contracts/team-protocol/workflows-v1";
import type { WorkRequest } from "@dani-dex/team-client/running-work";
import { createEffect, createMemo, createSignal } from "solid-js";
import { serverSupportsCapability } from "../servers/server-capabilities";
import { desktopWorkflowList, onDesktopWorkflowsChanged } from "./workflows-port";

const FIRST_READ_MS = 2_000;
const NEXT_READ_MS = 500;

function waitingWorkflows(summaries: readonly WorkflowSummary[]): WorkRequest[] {
  return summaries.flatMap(({ id, title, lastRun }) =>
    lastRun?.status === "approval"
      ? [
          {
            key: `workflow\n${id}`,
            reason: "approval" as const,
            place: { kind: "workflow" as const, agentId: null, workflowId: id, title },
            detail: null,
          },
        ]
      : [],
  );
}

export function createWorkflowRequests(server: () => ServerSummary | undefined): () => readonly WorkRequest[] {
  const [requests, setRequests] = createSignal<readonly WorkRequest[]>([]);
  const serverId = createMemo(() => {
    const current = server();
    if (!current) return undefined;
    return current.kind === "local" || serverSupportsCapability(current, WORKFLOWS_CAPABILITY) ? current.id : undefined;
  });
  createEffect(serverId, (id) => {
    setRequests([]);
    if (id === undefined) return;
    let latest = 0;
    let timer: number | undefined;
    const read = () => {
      timer = undefined;
      const request = ++latest;
      void desktopWorkflowList(id).then(
        (summaries) => {
          if (request === latest) setRequests(waitingWorkflows(summaries));
        },
        () => undefined,
      );
    };
    const readIn = (delay: number) => {
      timer ??= window.setTimeout(read, delay);
    };
    const stop = onDesktopWorkflowsChanged((changedServerId) => {
      if (changedServerId === id) readIn(NEXT_READ_MS);
    });
    readIn(FIRST_READ_MS);
    return () => {
      latest += 1;
      window.clearTimeout(timer);
      stop();
    };
  });
  return requests;
}
