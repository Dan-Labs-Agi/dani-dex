import { Effect } from "effect";
import type { MessagingThreads } from "../../messaging/messaging-threads";
import { channelLane, laneChannelId, type MailboxStore, MESSAGING_LANE } from "../../stores/mailbox-store";
import type { ConversationRuntime } from "../conversation/conversation-runtime";
import type { TaskReportState } from "./delivery-content";

export interface TaskLanes {
  threadId(taskId: string): string | null;
  openTaskIds(agentId: string): readonly string[];
  limit(agentId: string): number;
  oneTurnAtATime(agentId: string): boolean;
  isRoutineThread(taskId: string): boolean;
  taskReport(taskId: string): TaskReportState | null;
}

export interface Lane {
  readonly agentId: string;
  readonly taskId: string | null;
}

export function laneTaskId(lane: Lane): string | null {
  return lane.taskId !== null && lane.taskId !== MESSAGING_LANE && laneChannelId(lane.taskId) === null
    ? lane.taskId
    : null;
}

export function laneKey(lane: Lane): string {
  return lane.taskId === null ? lane.agentId : `${lane.agentId}\u0000${lane.taskId}`;
}

export function laneOf(key: string): Lane {
  const separator = key.indexOf("\u0000");
  return separator < 0
    ? { agentId: key, taskId: null }
    : { agentId: key.slice(0, separator), taskId: key.slice(separator + 1) };
}

export const mainLane = (agentId: string): Lane => ({ agentId, taskId: null });
const messagingLane = (agentId: string): Lane => ({ agentId, taskId: MESSAGING_LANE });

interface DrainLaneActivityOptions {
  mailbox: MailboxStore;
  conversation: ConversationRuntime;
  tasks: TaskLanes;
  messaging: MessagingThreads | undefined;
  isDraining(key: string): boolean;
  staleTurnSettlement(
    agentId: string,
    threadId: string,
    turnId: string,
    channelLaneId: string | undefined,
  ): Effect.Effect<void> | null;
  orphanedDeliveryRecovery(agentId: string): Effect.Effect<void> | null;
}

export class DrainLaneActivity {
  readonly #mailbox: MailboxStore;
  readonly #conversation: ConversationRuntime;
  readonly #tasks: TaskLanes;
  readonly #messaging: MessagingThreads | undefined;
  readonly #isDraining: DrainLaneActivityOptions["isDraining"];
  readonly #staleTurnSettlement: DrainLaneActivityOptions["staleTurnSettlement"];
  readonly #orphanedDeliveryRecovery: DrainLaneActivityOptions["orphanedDeliveryRecovery"];
  readonly #settlingTurns = new Set<string>();
  readonly #recoveringAgents = new Set<string>();

  constructor(options: DrainLaneActivityOptions) {
    this.#mailbox = options.mailbox;
    this.#conversation = options.conversation;
    this.#tasks = options.tasks;
    this.#messaging = options.messaging;
    this.#isDraining = options.isDraining;
    this.#staleTurnSettlement = options.staleTurnSettlement;
    this.#orphanedDeliveryRecovery = options.orphanedDeliveryRecovery;
  }

  lanesOf(agentId: string): Lane[] {
    const channels = new Set(this.#mailbox.channelLanes(agentId));
    for (const snapshot of this.#conversation.workingChannelSnapshots(agentId)) {
      const channelId = this.#conversation.channelForThread(snapshot.threadId);
      if (channelId) channels.add(channelLane(channelId));
    }
    return [
      mainLane(agentId),
      messagingLane(agentId),
      ...this.#tasks.openTaskIds(agentId).map((taskId) => ({ agentId, taskId })),
      ...[...channels].map((taskId) => ({ agentId, taskId })),
    ];
  }

  runningChannelTurns(agentId: string, exceptLaneId: string | null): number {
    return this.lanesOf(agentId).filter(
      (other) => other.taskId !== exceptLaneId && laneChannelId(other.taskId) !== null && this.laneRunning(other),
    ).length;
  }

  runningTasks(agentId: string, exceptTaskId: string | null): number {
    return this.#tasks
      .openTaskIds(agentId)
      .filter((other) => other !== exceptTaskId && this.laneRunning({ agentId, taskId: other })).length;
  }

  laneRunning(lane: Lane): boolean {
    return (
      this.#isDraining(laneKey(lane)) ||
      this.laneTurnActive(lane) ||
      this.#mailbox.laneActive(lane.agentId, lane.taskId)
    );
  }

  laneTurnActive(lane: Lane): boolean {
    if (lane.taskId === null || lane.taskId === MESSAGING_LANE || laneChannelId(lane.taskId) !== null)
      return this.#heldTurnSnapshot(lane) !== undefined;
    const threadId = this.#tasks.threadId(lane.taskId);
    return this.#conversation
      .workingTaskSnapshots(lane.agentId)
      .some((snapshot) => snapshot.threadId === threadId && snapshot.activeTurnId);
  }

  #ownThreadTurnActive(agentId: string, messaging: boolean): boolean {
    return this.#ownThreadTurn(agentId, messaging) !== undefined;
  }

  #ownThreadTurn(agentId: string, messaging: boolean) {
    return [...this.#conversation.activeSnapshots()].find(
      ([id, snapshot]) =>
        id === agentId &&
        Boolean(snapshot.activeTurnId) &&
        !this.#conversation.isSideThread(snapshot.threadId) &&
        messaging ===
          (snapshot.threadId !== null &&
            this.#conversation.isExecutionThread(snapshot.threadId) &&
            this.#messaging?.inMessagingLane(agentId, snapshot.threadId) === true),
    )?.[1];
  }

  #heldTurnSnapshot(lane: Lane) {
    if (lane.taskId === null || lane.taskId === MESSAGING_LANE)
      return this.#ownThreadTurn(lane.agentId, lane.taskId === MESSAGING_LANE);
    const channelId = laneChannelId(lane.taskId);
    if (channelId === null) return undefined;
    return this.#conversation
      .workingChannelSnapshots(lane.agentId)
      .find((snapshot) => this.#conversation.channelForThread(snapshot.threadId) === channelId);
  }

  settleStaleTurn(lane: Lane): void {
    const snapshot = this.#heldTurnSnapshot(lane);
    const turnId = snapshot?.activeTurnId;
    if (!snapshot?.threadId || !turnId || this.#settlingTurns.has(turnId)) return;
    const channelLaneId = lane.taskId !== null && laneChannelId(lane.taskId) !== null ? lane.taskId : undefined;
    const settlement = this.#staleTurnSettlement(lane.agentId, snapshot.threadId, turnId, channelLaneId);
    if (!settlement) return;
    this.#settlingTurns.add(turnId);
    Effect.runFork(settlement.pipe(Effect.ensuring(Effect.sync(() => this.#settlingTurns.delete(turnId)))));
  }

  recoverIdleLane(lane: Lane): void {
    const { agentId, taskId } = lane;
    if (
      taskId !== null ||
      this.#recoveringAgents.has(agentId) ||
      this.laneTurnActive(lane) ||
      !this.#mailbox.laneActive(agentId, taskId)
    )
      return;
    const recovery = this.#orphanedDeliveryRecovery(agentId);
    if (!recovery) return;
    this.#recoveringAgents.add(agentId);
    Effect.runFork(recovery.pipe(Effect.ensuring(Effect.sync(() => this.#recoveringAgents.delete(agentId)))));
  }

  messagingTurnActive(agentId: string): boolean {
    return this.#ownThreadTurnActive(agentId, true);
  }

  channelTurnLimit(agentId: string): number {
    return Math.max(1, this.#tasks.limit(agentId) - this.runningTasks(agentId, null));
  }

  channelTurnFull(agentId: string, channelId: string): boolean {
    const channelLanes = this.lanesOf(agentId).filter((lane) => laneChannelId(lane.taskId) !== null);
    for (const lane of channelLanes) if (!this.#mailbox.laneActive(agentId, lane.taskId)) this.settleStaleTurn(lane);
    return (
      channelLanes.some((lane) => laneChannelId(lane.taskId) === channelId) ||
      channelLanes.length >= this.channelTurnLimit(agentId)
    );
  }
}
