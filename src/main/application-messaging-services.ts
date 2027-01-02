import { join } from "node:path";
import { decodeRecord, requiredString } from "@dani-dex/contracts/ipc-decoding";
import { sourceText } from "@dani-dex/i18n/source";
import { type Logger, toLogValue } from "@dani-dex/logging";
import { makeWASocket } from "@dani-dex/whatsapp/baileys";
import { makeDaniDexSignalRepository } from "@dani-dex/whatsapp/signal-repository";
import { Effect } from "effect";
import { app, session } from "electron";
import type { AgentService } from "../backend/agent/agent-service";
import { runCauseEffect } from "../backend/effect-boundary";
import { dataFilePath } from "../backend/files/data-file-path";
import { DiscordConnectFailed, toDiscordConnectFailed } from "../backend/messaging/discord/discord-connect";
import { discordDriver } from "../backend/messaging/discord/discord-driver";
import type { VoiceNoteTranscriber } from "../backend/messaging/messaging-inbound-files";
import { MessagingOperationFailed, MessagingService } from "../backend/messaging/messaging-service";
import { SlackConnectFailed, toSlackConnectFailed } from "../backend/messaging/slack/slack-connect";
import { slackDriver } from "../backend/messaging/slack/slack-driver";
import { telegramDriver } from "../backend/messaging/telegram/telegram-driver";
import { whatsAppDriver } from "../backend/messaging/whatsapp/whatsapp-driver";
import { WhatsAppRuntime } from "../backend/messaging/whatsapp/whatsapp-runtime";
import type { SidebarLayoutStore } from "../backend/stores/sidebar-layout-store";
import type { CentralAuthManager } from "./account/central-auth-manager";
import { TEARDOWN_ORDER } from "./application-service-teardown-order";
import { SignalIngress } from "./hosting/signal-ingress";
import { loadIngressQueueKey } from "./ingress-queue-key";
import { MessagingCredentialStore } from "./integrations/messaging-credential-store";
import { SLACK_DEV_CALLBACK_PATH, startSlackDevCallbackServer } from "./integrations/slack-dev-callback-server";
import type { TeardownRegistry } from "./lifecycle/teardown-registry";
import { type RemoteWorkflowError, toRemoteWorkflowError } from "./remote-service-effects";
import type { SecretStorageCipher } from "./secret-storage-cipher";

const MESSAGING_CREDENTIAL_FILE = "dani-dex-messaging-credentials-v1.json";
const INGRESS_QUEUE_KEY_FILE = "dani-dex-ingress-queue-key-v1.json";

interface MessagingServicesContext {
  teardown: TeardownRegistry;
  logger: Logger;
  secretCipher: SecretStorageCipher;
  centralAuth: CentralAuthManager;
  accountSession: Pick<CentralAuthManager, "requestAuthorized">;
  service: AgentService;
  sidebarLayout: SidebarLayoutStore;
  readHostId: () => string | null;
  issueGitHubRoute: (hostId: string) => Effect.Effect<string, RemoteWorkflowError>;
  openLink: (url: string) => Promise<void>;
  transcribeVoiceNote: VoiceNoteTranscriber;
}

export async function createMessagingServices({
  teardown,
  logger,
  secretCipher,
  centralAuth,
  accountSession,
  service,
  sidebarLayout,
  readHostId,
  issueGitHubRoute,
  openLink,
  transcribeVoiceNote,
}: MessagingServicesContext): Promise<{ messaging: MessagingService; signalIngress: SignalIngress }> {
  const messagingCredentials = new MessagingCredentialStore(
    dataFilePath(app.getPath("userData"), MESSAGING_CREDENTIAL_FILE),
    secretCipher,
  );
  const messagingCredentialLoadError = await Effect.runPromise(messagingCredentials.load());
  if (messagingCredentialLoadError)
    logger.warn(
      `dani-dex could not read the messaging token file (${messagingCredentialLoadError.name}). It was left unchanged.`,
    );
  const signalIngress = new SignalIngress({
    hostId: readHostId,
    signedIn: () => {
      const hostId = readHostId();
      if (hostId && centralAuth.hostSiteCredential(hostId)) return true;
      try {
        centralAuth.getSignedInUser();
        return true;
      } catch {
        return false;
      }
    },
    issueTicket: (hostId) => centralAuth.issueRemoteHostTicket(hostId).pipe(toRemoteWorkflowError),
    issueSlackRoute: (hostId) => centralAuth.issueSlackRoute(hostId).pipe(toRemoteWorkflowError),
    issueDiscordRoute: (hostId) => centralAuth.issueDiscordRoute(hostId).pipe(toRemoteWorkflowError),
    issueWebhookRoute: (hostId) => centralAuth.issueWebhookRoute(hostId).pipe(toRemoteWorkflowError),
    issueTelegramRoute: (hostId) => centralAuth.issueTelegramRoute(hostId).pipe(toRemoteWorkflowError),
    issueIngressTickets: (hostId, routes) =>
      centralAuth.issueIngressTickets(hostId, routes).pipe(toRemoteWorkflowError),
    issueGitHubRoute,
    queueKey: () => loadIngressQueueKey(dataFilePath(app.getPath("userData"), INGRESS_QUEUE_KEY_FILE), secretCipher),
    resolveProxy: (url) =>
      Effect.tryPromise(() => session.defaultSession.resolveProxy(url)).pipe(
        Effect.tapError(() =>
          Effect.sync(() => logger.warn("dani-dex could not read the proxy settings. Signal connects directly.")),
        ),
        Effect.orElseSucceed(() => "DIRECT"),
      ),
  });
  teardown.push(TEARDOWN_ORDER.signalIngress, "the Signal ingress socket", () =>
    Effect.runPromise(signalIngress.dispose()),
  );
  const developmentSlackCallbackPort = app.isPackaged ? 0 : Number(process.env.DANI_DEX_DEV_SLACK_CALLBACK_PORT ?? 0);
  const whatsapp = new WhatsAppRuntime({
    root: join(app.getPath("userData"), "whatsapp"),
    createSocket: (config) => makeWASocket(config),
    makeSignalRepository: makeDaniDexSignalRepository,
  });
  const messaging = new MessagingService({
    threads: service.messaging,
    agents: {
      listAgents: () => service.listAgents(),
      respondToApproval: (input) => service.respondToApproval(input, { owner: false }),
      approvalExecutionThreadId: (requestId) => service.approvalExecutionThreadId(requestId),
      onEvent: (listener) => {
        service.on("event", listener);
        return () => service.off("event", listener);
      },
      createAgentProfile: (input) => service.createAgentProfile(input),
      createMemory: (input) => service.createMemory(input),
      ensureDeletable: (agentId) => service.ensureAgentDeletable(agentId),
      deleteAgent: (agentId) => service.deleteAgent(agentId),
      sidebarChatIds: () => service.sidebarChatIds(),
    },
    credentials: messagingCredentials,
    drivers: [
      slackDriver({ ingress: signalIngress }),
      discordDriver({ ingress: signalIngress }),
      telegramDriver({ ingress: signalIngress, history: service.messaging.history }),
      whatsAppDriver({ runtime: whatsapp }),
    ],
    downloadsRoot: join(app.getPath("userData"), "messaging-downloads"),
    statusPath: dataFilePath(app.getPath("userData"), "dani-dex-messaging-status-v1.json"),
    ingress: signalIngress,
    whatsapp,
    sidebar: sidebarLayout,
    transcribeVoiceNote,
    slackApp: {
      authorize: (input) =>
        Effect.suspend(() => {
          const hostId = readHostId();
          if (!hostId)
            return Effect.fail(
              new SlackConnectFailed({ cause: new Error(sourceText("error.messaging.relayUnavailable")) }),
            );
          return accountSession
            .requestAuthorized(
              "/v2/slack/authorize",
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  hostId,
                  ...input,
                  ...(developmentSlackCallbackPort > 0
                    ? { returnUrl: `http://127.0.0.1:${developmentSlackCallbackPort}${SLACK_DEV_CALLBACK_PATH}` }
                    : {}),
                }),
              },
              (value) => requiredString(decodeRecord(value, "Slack sign-in"), "authorizeUrl"),
            )
            .pipe(toSlackConnectFailed);
        }),
      unlink: (workspaceId) =>
        Effect.suspend(() => {
          const hostId = readHostId();
          return hostId
            ? centralAuth.unlinkSlackWorkspace(hostId, workspaceId).pipe(toSlackConnectFailed)
            : Effect.void;
        }),
      openExternal: openLink,
    },
    discordApp: {
      authorize: (input) =>
        Effect.suspend(() => {
          const hostId = readHostId();
          if (!hostId)
            return Effect.fail(
              new DiscordConnectFailed({ cause: new Error(sourceText("error.messaging.discordRelayUnavailable")) }),
            );
          return accountSession
            .requestAuthorized(
              "/v2/discord/authorize",
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ hostId, ...input }),
              },
              (value) => requiredString(decodeRecord(value, "Discord sign-in"), "authorizeUrl"),
            )
            .pipe(toDiscordConnectFailed);
        }),
      unlink: (guildId) =>
        Effect.suspend(() => {
          const hostId = readHostId();
          return hostId ? centralAuth.unlinkDiscordGuild(hostId, guildId).pipe(toDiscordConnectFailed) : Effect.void;
        }),
      openExternal: openLink,
    },
    telegramApp: {
      createLink: () =>
        Effect.suspend(() => {
          const hostId = readHostId();
          if (!hostId)
            return Effect.fail(
              new MessagingOperationFailed({
                cause: new Error(sourceText("error.messaging.telegramRelayUnavailable")),
              }),
            );
          return centralAuth.createTelegramLink(hostId).pipe(
            Effect.mapError(({ cause }) => {
              const notConfigured =
                cause instanceof Error && "code" in cause && cause.code === "telegram_not_configured";
              return new MessagingOperationFailed({
                cause: notConfigured ? new Error(sourceText("error.messaging.telegramServiceUnavailable")) : cause,
              });
            }),
          );
        }),
      unlink: (chatId) =>
        Effect.suspend(() => {
          const hostId = readHostId();
          return hostId
            ? centralAuth
                .unlinkTelegramChat(hostId, chatId)
                .pipe(Effect.mapError((error) => new MessagingOperationFailed({ cause: error.cause })))
            : Effect.void;
        }),
      openExternal: openLink,
    },
  });
  void runCauseEffect(messaging.start()).catch((error) =>
    logger.warn("Messaging connections did not start.", toLogValue(error)),
  );
  teardown.push(TEARDOWN_ORDER.messaging, "the messaging connections", () => Effect.runPromise(messaging.stop()));
  if (developmentSlackCallbackPort > 0) {
    const callback = await startSlackDevCallbackServer(developmentSlackCallbackPort, async (nonce, grant) => {
      const received = await runCauseEffect(messaging.completeSlackWorkspace(nonce, grant));
      if (received) app.focus({ steal: true });
      return received;
    });
    teardown.push(TEARDOWN_ORDER.signalIngress, "the Slack development callback", () => callback.close());
  }
  return { messaging, signalIngress };
}
