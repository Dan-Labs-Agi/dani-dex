import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { AGENT_PROVIDERS, DEFAULT_APPROVAL_AUTOMATION_PREFERENCE } from "@dani-dex/contracts/ipc";
import { sourceText } from "@dani-dex/i18n/source";
import { Effect } from "effect";
import type { AgentBrowserHost } from "../../../src/backend/agent/turns/turn-lifecycle";

const OUT = resolve(import.meta.dirname, "../../../.dani-build/agent-delete-tool-e2e");
const root = await mkdtemp(join(tmpdir(), "dani-dex-delete-tool-"));
const userData = join(root, "user-data");
const home = join(root, "home");
const fakeHermes = join(root, "hermes");
const fakeLog = join(root, "hermes.jsonl");

process.env.HOME = home;
process.env.HERMES_HOME = join(home, ".hermes");
process.env.DANI_DEX_HERMES_PATH = fakeHermes;
mkdirSync(home, { recursive: true });

const { AgentService } = await import("../../../src/backend/agent/agent-service");
const { AgentStore } = await import("../../../src/backend/stores/agent-store");
const { runCauseEffect } = await import("../../../src/backend/effect-boundary");
const { MailboxStore } = await import("../../../src/backend/stores/mailbox-store");
const { DaniDexDatabase } = await import("../../../src/backend/dani-dex-database");
const { SidebarLayoutStore } = await import("../../../src/backend/stores/sidebar-layout-store");
const { ApprovalAutomation } = await import("../../../src/main/approval-automation-store");
const { duplicateAgentIntoLayout } = await import("../../../src/backend/agent/duplication-gate");
const { LibraryFoldersStore } = await import("../../../src/backend/stores/library-folders-store");

const CALL_MARK = "DELETE-CALL";
const PERSON = { id: "local", name: "Alex" };
const MEMBER = { id: "member-remote", name: "Sam" };
const REFUSAL = "Only a person's message";

interface ToolLog {
  turnId: string;
  result: { success: boolean; contentItems: { type: string; text: string }[] } | null;
  error: unknown;
}

const unused = () => Effect.die(new Error("Not used by this check."));
const browser: AgentBrowserHost = {
  listTabs: () => [],
  toolCanUseTab: () => false,
  beginTakeover: unused,
  endTakeover: () => {},
  resolveUploadTarget: unused,
  handleDynamicTool: unused,
  userControlTabFor: () => null,
  awaitUserControlRelease: unused,
  onChanged: () => () => {},
  onControlChanged: () => () => {},
  onDocumentChanged: () => () => {},
  clearControls: () => {},
  endControl: () => {},
  close: () => Effect.void,
  clearAgentSession: () => Effect.void,
  shareTab: () => undefined,
  unshareThread: () => undefined,
  agentTab: () => null,
};

async function waitFor<T>(label: string, read: () => T | null | undefined | false, timeoutMs = 20_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}.`);
    await new Promise((done) => setTimeout(done, 25));
  }
}

function toolLogs(): ToolLog[] {
  let text = "";
  try {
    text = readFileSync(fakeLog, "utf8");
  } catch {
    return [];
  }
  // A writer may be mid-line: the piece after the last newline is not whole yet.
  return text
    .split("\n")
    .slice(0, -1)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function pass(name: string, condition: boolean, detail?: string) {
  report.checks.push({ name, passed: condition });
  assert.ok(condition, detail ? `${name}: ${detail}` : name);
}

const report: {
  calls: { name: string; turnId: string; success: boolean | null; text: string }[];
  checks: { name: string; passed: boolean }[];
  passed: boolean;
  error?: string;
} = { calls: [], checks: [], passed: false };

const { installFakeAgent } = await import("../../provider-fakes/host");
await installFakeAgent(fakeHermes, "hermes", { FAKE_LOG: fakeLog, FAKE_CALL_MARK: CALL_MARK });
const database = new DaniDexDatabase(userData);
const store = new AgentStore(userData, home, database);
const mailbox = new MailboxStore(userData, store.sharedRoot, store.database);
const sidebar = new SidebarLayoutStore(join(userData, "sidebar-layout.json"));
const library = new LibraryFoldersStore(join(userData, "library-folders.json"));
const approvalAutomation = new ApprovalAutomation({
  path: join(userData, "approval-automation.json"),
  initial: DEFAULT_APPROVAL_AUTOMATION_PREFERENCE,
  knownAgentIds: () => store.list().map(({ id }) => id),
});
const agents = new AgentService({
  store,
  mailbox,
  browser,
  sidebarLayout: sidebar,
  libraryFolders: {
    getSnapshot: () => library.getSnapshot(),
    placeInPath: (agentId, names, fileIds, context) => library.placeInPath(agentId, names, fileIds, context),
    mutate: (action, context) => library.mutate(action, context),
    removeAgent: (agentId) => library.removeAgent(agentId),
    fileAgents: () => Effect.succeed(new Map<string, string | null>()),
    fileWorkflows: () => Effect.succeed(new Map()),
  },
  preferredProvider: "dani",
  offProviders: AGENT_PROVIDERS.filter((provider) => provider !== "dani"),
  timezone: () => "UTC",
  channelRemotePerson: (personId) => personId === MEMBER.id,
  approvalAutomation,
});

const approvals: { requestId: string | number; reason: string | null }[] = [];
agents.on("event", (event) => {
  if (event.type === "approval") approvals.push({ requestId: event.approval.requestId, reason: event.approval.reason });
});

function idle(agentId: string) {
  return waitFor("the chat turn to end", () =>
    agents
      .listQueue(agentId)
      .deliveries.every((delivery) => !["queued", "starting", "running"].includes(delivery.status)),
  );
}

async function logged(name: string, before: number) {
  const entry = await waitFor(`${name} tool result`, () => toolLogs()[before]);
  const text = entry.result?.contentItems.map((item) => item.text).join("\n") ?? JSON.stringify(entry.error);
  report.calls.push({ name, turnId: entry.turnId, success: entry.result?.success === true, text });
  return { success: entry.result?.success === true, text };
}

const callText = (agentIds: string[]) =>
  `${CALL_MARK} <<ARGS${JSON.stringify({ __tool: "delete_agent", agentIds })}ARGS>>`;

async function callFromChat(name: string, agentId: string, agentIds: string[], sender = PERSON) {
  const before = toolLogs().length;
  await runCauseEffect(agents.sendMessage({ agentId, text: callText(agentIds) }, sender));
  const result = await logged(name, before);
  await idle(agentId);
  return result;
}

async function callFromRoutine(name: string, agentId: string, agentIds: string[]) {
  const before = toolLogs().length;
  const routine = agents.createRoutine({
    agentId,
    name,
    instruction: callText(agentIds),
    active: false,
    timezone: "UTC",
    schedule: { kind: "daily", time: "09:00" },
  });
  await runCauseEffect(agents.testRoutine({ agentId, routineId: routine.id }));
  const result = await logged(name, before);
  await idle(agentId);
  return result;
}

const exists = (agentId: string) => agents.listAgents().some((agent) => agent.id === agentId);

try {
  await runCauseEffect(sidebar.initialize());
  await runCauseEffect(library.initialize());
  await runCauseEffect(agents.initialize());
  const chief = await runCauseEffect(
    agents.createAgent({
      name: "Chief",
      description: "Chief organizes the team.",
      avatarSeed: "chief",
      avatarHue: null,
      initialMessage: "Hello.",
    }),
  );
  await idle(chief.id);
  pass("a new agent starts in Ask", !approvalAutomation.autoApproves(chief.id));
  const askingCopy = await runCauseEffect(duplicateAgentIntoLayout(agents, sidebar, chief.id));
  pass("a copy of an agent in Ask is in Ask", !approvalAutomation.autoApproves(askingCopy.agent.id));
  await runCauseEffect(approvalAutomation.set({ agentId: chief.id, autoApprove: true }));
  const freeCopy = await runCauseEffect(duplicateAgentIntoLayout(agents, sidebar, chief.id));
  pass("a copy of an agent that does not ask does not ask", approvalAutomation.autoApproves(freeCopy.agent.id));
  for (const copy of [askingCopy, freeCopy]) await runCauseEffect(agents.deleteAgent(copy.agent.id));
  const profile = (name: string) =>
    runCauseEffect(
      agents.createAgentProfile({
        name,
        description: name,
        avatarSeed: name.toLowerCase().replace(" ", "-"),
        avatarHue: null,
      }),
    );
  const editorA = await profile("Editor A");
  pass("a new agent profile starts in Ask", !approvalAutomation.autoApproves(editorA.id));
  const editorB = await profile("Editor B");
  const keeper = await profile("Keeper");
  const twinB = await profile("Editor B");
  const ids = new Set(agents.listAgents().map((agent) => agent.id));
  const folderContext = { agentIds: ids, fileAgent: () => undefined };
  await runCauseEffect(
    library.mutate({ type: "create", id: "folder-a", agentId: editorA.id, name: "Drafts" }, folderContext),
  );
  await runCauseEffect(
    library.mutate({ type: "create", id: "folder-k", agentId: keeper.id, name: "Notes" }, folderContext),
  );
  await runCauseEffect(sidebar.mutate({ type: "create", name: "Editors", agentId: editorA.id }, ids));
  const sectionId = sidebar.getSnapshot().agentAssignments[editorA.id];
  assert.ok(sectionId, "Editor A is in the Editors section.");
  await runCauseEffect(sidebar.mutate({ type: "assign", agentId: keeper.id, sectionId }, ids));
  const targets = [editorA.id, editorB.id];

  const fromRoutine = await callFromRoutine("delete from a routine run", chief.id, targets);
  pass(
    "A routine run cannot delete an agent",
    !fromRoutine.success && fromRoutine.text.includes(REFUSAL),
    fromRoutine.text,
  );
  const fromMember = await callFromChat("delete from a team member", chief.id, targets, MEMBER);
  pass(
    "A team member's message cannot delete an agent",
    !fromMember.success && fromMember.text.includes(REFUSAL),
    fromMember.text,
  );
  const self = await callFromChat("delete itself", chief.id, [editorA.id, chief.id]);
  pass("An agent cannot delete itself", !self.success && self.text.includes("cannot delete yourself"), self.text);
  const unknown = await callFromChat("delete an unknown agent", chief.id, [editorA.id, "agent-missing"]);
  pass(
    "An unknown id fails and names the id",
    !unknown.success && unknown.text.includes("agent-missing"),
    unknown.text,
  );
  pass("No refused call showed an approval card", approvals.length === 0, JSON.stringify(approvals));
  pass(
    "The refused calls deleted nothing",
    [chief.id, editorA.id, editorB.id, keeper.id, twinB.id].every(exists),
    JSON.stringify(agents.listAgents().map((agent) => agent.name)),
  );

  const declinedCall = callFromChat("delete declined", chief.id, targets);
  const declinedCard = await waitFor("the first card", () => approvals[0]);
  await runCauseEffect(agents.respondToApproval({ requestId: declinedCard.requestId, decision: "decline" }));
  const declined = await declinedCall;
  pass(
    "A deletion waits for the owner's card, which names the agents, also with Full access",
    declinedCard.reason === sourceText("status.agent.deleteAgents", { agents: `Editor A, Editor B (${editorB.id})` }),
    String(declinedCard.reason),
  );
  pass(
    "A declined card deletes nothing",
    declined.success && declined.text.includes('"declined"') && exists(editorA.id) && exists(editorB.id),
    declined.text,
  );

  const acceptedCall = callFromChat("delete accepted", chief.id, targets);
  const card = await waitFor("the second card", () => approvals[1]);
  const byMember = await Effect.runPromise(
    Effect.result(agents.respondToApproval({ requestId: card.requestId, decision: "accept" }, { owner: false })),
  );
  pass("A member cannot answer the card", byMember._tag === "Failure" && exists(editorA.id), JSON.stringify(byMember));
  await runCauseEffect(agents.respondToApproval({ requestId: card.requestId, decision: "accept" }));
  const accepted = await acceptedCall;
  const result = JSON.parse(accepted.text);
  pass(
    "After the owner accepts, the agents are deleted",
    accepted.success && result.status === "deleted" && result.deleted === 2 && result.failed === 0,
    accepted.text,
  );
  pass("The deleted agents are not listed", !exists(editorA.id) && !exists(editorB.id));
  pass("The other agents stay", exists(chief.id) && exists(keeper.id) && exists(twinB.id));
  const layout = sidebar.getSnapshot();
  pass(
    "The sidebar no longer places the deleted agents, and keeps the others",
    !(editorA.id in layout.agentAssignments) &&
      !layout.agentOrder.includes(editorA.id) &&
      !layout.agentOrder.includes(editorB.id) &&
      layout.agentAssignments[keeper.id] === sectionId,
    JSON.stringify(layout),
  );
  const folders = library.getSnapshot().folders;
  pass(
    "The Library no longer has folders of the deleted agents, and keeps the others",
    !folders.some((folder) => folder.agentId === editorA.id) &&
      folders.some((folder) => folder.id === "folder-k" && folder.agentId === keeper.id),
    JSON.stringify(folders),
  );

  report.passed = true;
} catch (error) {
  report.error = error instanceof Error ? (error.stack ?? error.message) : String(error);
  process.exitCode = 1;
} finally {
  await runCauseEffect(agents.stop()).catch(() => {});
  database.close();
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  await rm(root, { recursive: true, force: true });
  process.stdout.write(`${report.passed ? "PASS" : "FAIL"} ${join(OUT, "report.json")}\n`);
  if (report.error) process.stdout.write(`${report.error}\n`);
}
