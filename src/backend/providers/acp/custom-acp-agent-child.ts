import { sourceText } from "@dani-dex/i18n/source";
import { confineSpawnTarget, customAgentStatePaths, type ProcessConfinement } from "../../process/process-confinement";
import type { AgentClient } from "../agent-client";
import { discoveryFolder } from "../provider-discovery-folder";
import type { ProviderClientContext } from "../provider-drivers";
import { AcpAgentClient, type AcpHistoryPersistence } from "./acp-client";
import { customAgentFlavor } from "./acp-flavor";
import { acpSessionSteers, steerAcpSession } from "./acp-session-steering";
import { type CustomAgentConfig, isDeniedWriteLine } from "./custom-acp-agents-client";

export function customAgentChild(
  config: CustomAgentConfig,
  executable: string,
  folder: string | null,
  timeout: number,
  context: ProviderClientContext,
  confinement: ProcessConfinement | undefined,
  profileGeneration: boolean,
  history?: AcpHistoryPersistence,
  launchPath?: string | null,
): AgentClient {
  const env = {
    ...(launchPath ? { PATH: launchPath } : {}),
    ...Object.fromEntries(config.env.map((entry) => [entry.name, entry.value])),
  };
  const values = config.env.map((entry) => entry.value);
  return new AcpAgentClient({ executable, version: "", source: "system" }, timeout, {
    provider: "acp",
    flavor: customAgentFlavor(config.command),
    label: config.name,
    allowNoModels: true,
    discoveryCwd: () => folder ?? discoveryFolder(config.id),
    redactValues: () => values,
    argv: config.args,
    env,
    ...(profileGeneration ? { profileGeneration: true } : {}),
    history: profileGeneration ? undefined : history,
    ...(confinement
      ? {
          confine: (target) => confineSpawnTarget(target, confinement, customAgentStatePaths()),
          causeLine: isDeniedWriteLine,
        }
      : {}),
    signInMessage: sourceText("error.provider.customAgentSignIn"),
    servesModel: () => savedCustomAgents(context).some((saved) => saved.id === config.id),
    steer: steerAcpSession,
    steers: acpSessionSteers,
    ...(profileGeneration
      ? {}
      : {
          extraEnv: () =>
            Object.fromEntries(
              Object.entries(context.agentEnvironment?.({ ...process.env, ...env }) ?? {}).filter(
                ([name]) =>
                  name.startsWith("GIT_CONFIG_") ||
                  !(name in env || (name === "SSL_CERT_FILE" && "SSL_CERT_DIR" in env)),
              ),
            ),
          mcpServers: context.mcpServers,
          fitImage: context.fitImage,
          reportMcpDrops: context.reportMcpDrops,
          mcpToolRuntimes: context.mcpToolRuntimes,
          mcpEndpoint: context.mcpEndpoint,
        }),
  });
}

export function savedCustomAgents(context: ProviderClientContext): readonly CustomAgentConfig[] {
  return context.customAgents?.() ?? [];
}
