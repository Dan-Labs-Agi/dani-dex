import {
  WORKFLOW_CATALOG_PROVIDERS,
  WORKFLOW_MEDIA_SERVICE_ACCOUNT_MAX,
  WORKFLOW_MEDIA_SERVICE_ACCOUNT_NAME_MAX,
  type WorkflowCatalogProvider,
  type WorkflowMediaCredits,
} from "@dani-dex/contracts/ipc";
import { sourceText } from "@dani-dex/i18n";
import { createDaniDexLogger } from "@dani-dex/logging";
import { workflowMediaCreditsOf } from "@dani-dex/team-client/workflow-decoding";
import { Effect } from "effect";
import { HIGGSFIELD_MCP_HOST, readHiggsfieldCredits } from "../../workflows/higgsfield-media";
import { readSunraCredits, SUNRA_MCP_HOST } from "../../workflows/sunra-media";
import { ProfileGenerationFailed } from "../profiles/profile-generation";
import type { McpGateway } from "../tools/mcp-gateway";

const logger = createDaniDexLogger("agent-service");

const MEDIA_SERVICE_HOSTS: Readonly<Record<WorkflowCatalogProvider, string>> = {
  sunra: SUNRA_MCP_HOST,
  higgsfield: HIGGSFIELD_MCP_HOST,
};
const MEDIA_SERVICE_NAMES: Readonly<Record<WorkflowCatalogProvider, string>> = {
  sunra: "Sunra",
  higgsfield: "Higgsfield",
};

export function mediaSignIn(mcp: McpGateway, provider: WorkflowCatalogProvider) {
  return mcp.serviceSignIn(MEDIA_SERVICE_HOSTS[provider]);
}

export function mediaServiceAccounts(mcp: McpGateway) {
  const perService = Math.floor(WORKFLOW_MEDIA_SERVICE_ACCOUNT_MAX / WORKFLOW_CATALOG_PROVIDERS.length);
  return WORKFLOW_CATALOG_PROVIDERS.flatMap((provider) =>
    mcp
      .serviceSignIns(MEDIA_SERVICE_HOSTS[provider])
      .slice(0, perService)
      .map((signIn) => ({
        provider,
        signIn,
        account: {
          provider,
          id: signIn.id,
          name: signIn.name?.slice(0, WORKFLOW_MEDIA_SERVICE_ACCOUNT_NAME_MAX) ?? null,
        },
      })),
  );
}

export function mediaStepSignIn(mcp: McpGateway, provider: WorkflowCatalogProvider, account: string | null) {
  const signIn = mcp.serviceSignIn(MEDIA_SERVICE_HOSTS[provider], account);
  return account !== null && !signIn
    ? Effect.fail(
        new ProfileGenerationFailed({
          cause: new Error(sourceText("error.provider.accountNotFound", { provider: MEDIA_SERVICE_NAMES[provider] })),
        }),
      )
    : Effect.succeed(() => mcp.serviceSignIn(MEDIA_SERVICE_HOSTS[provider], account));
}

export const readServiceCredits = Effect.fn("AgentService.readServiceCredits")(function* (
  accounts: ReturnType<typeof mediaServiceAccounts>,
  all: Pick<WorkflowMediaCredits, "openbot"> | null,
) {
  const orNull = <A>(read: Effect.Effect<A, { readonly message: string }>, service: string) =>
    read.pipe(
      Effect.catch((failure) =>
        Effect.sync(() => {
          logger.warn("Could not read the media credits.", { service, error: failure.message });
          return null;
        }),
      ),
    );
  const credits = yield* Effect.all(
    accounts.map(({ provider, signIn }) =>
      orNull(provider === "sunra" ? readSunraCredits(signIn) : readHiggsfieldCredits(signIn), provider),
    ),
    { concurrency: "unbounded" },
  );
  const listed = accounts.map(({ account }, index) => ({ ...account, credits: credits[index] ?? null }));
  return {
    ...workflowMediaCreditsOf(listed),
    accounts: all ? listed : null,
    ...all,
  } satisfies WorkflowMediaCredits;
});
