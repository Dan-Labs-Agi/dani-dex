import { AGENT_BACKGROUND_WORK_CAPABILITY } from "@dani-dex/contracts/team-protocol/agent-background-work-v1";
import { AGENT_PENDING_RUNTIME_CAPABILITY } from "@dani-dex/contracts/team-protocol/agent-pending-runtime-v1";
import { TEAM_ATTACHMENT_DIMENSIONS_CAPABILITY } from "@dani-dex/contracts/team-protocol/attachment-dimensions-v1";
import {
  AGENT_ERROR_LINK_CAPABILITY,
  BROWSER_SIGN_IN_CAPABILITY,
  BROWSER_VAULT_SKIP_CAPABILITY,
  SKILL_LEARNING_CAPABILITY,
  TEAM_CONTEXT_USAGE_CAPABILITY,
  TEAM_MEMORY_CHANGES_CAPABILITY,
  TEAM_PROMPT_MULTI_SELECT_CAPABILITY,
  TEAM_SUBAGENTS_CAPABILITY,
  TEAM_UI_BLOCKS_CAPABILITY,
  TEAM_USAGE_GROUPS_CAPABILITY,
  TEAM_USAGE_READ_FAILED_CAPABILITY,
  TEAM_USAGE_TERTIARY_CAPABILITY,
  TEAM_VIDEO_GENERATION_CAPABILITY,
} from "@dani-dex/contracts/team-protocol/current";
import { TEAM_NEAR_PAYMENT_CAPABILITY } from "@dani-dex/contracts/team-protocol/near-payment-v1";
import { TEAM_PROMPT_DETAIL_CAPABILITY } from "@dani-dex/contracts/team-protocol/prompt-detail-v1";
import { QUEUE_HOLD_CAPABILITY, QUEUE_HOLD_SIGN_IN_CAPABILITY } from "@dani-dex/contracts/team-protocol/queue-hold-v1";
import { TEAM_REASONING_EFFORTS_CAPABILITY } from "@dani-dex/contracts/team-protocol/reasoning-efforts-v1";
import { TEAM_UI_BLOCK_AUTO_ANSWER_CAPABILITY } from "@dani-dex/contracts/team-protocol/ui-block-auto-answer-v1";
import { TEAM_UI_BLOCK_LOCATION_CAPABILITY } from "@dani-dex/contracts/team-protocol/ui-block-location-v1";
import { TEAM_UI_BLOCK_VAULT_CAPABILITY } from "@dani-dex/contracts/team-protocol/ui-block-vault-v1";
import { TEAM_LOCAL_PROVIDERS_CAPABILITY } from "@dani-dex/contracts/team-protocol/v5";
import { TEAM_CURSOR_CLINE_CAPABILITY } from "@dani-dex/contracts/team-protocol/v6";
import { TEAM_PI_MUSE_CAPABILITY } from "@dani-dex/contracts/team-protocol/v7";
import { TEAM_OPEN_PROVIDERS_CAPABILITY } from "@dani-dex/contracts/team-protocol/v8";

export function eventProtocol(capabilities: ReadonlySet<string>): 1 | 4 | 5 | 6 | 7 | 8 {
  if (capabilities.has(TEAM_OPEN_PROVIDERS_CAPABILITY)) return 8;
  if (capabilities.has(TEAM_PI_MUSE_CAPABILITY)) return 7;
  if (capabilities.has(TEAM_CURSOR_CLINE_CAPABILITY)) return 6;
  return capabilities.has(TEAM_LOCAL_PROVIDERS_CAPABILITY) ? 5 : capabilities.has("opencode") ? 4 : 1;
}

const EVENT_ENCODING_CAPABILITIES = [
  TEAM_REASONING_EFFORTS_CAPABILITY,
  "browser-secret-handoff",
  BROWSER_SIGN_IN_CAPABILITY,
  BROWSER_VAULT_SKIP_CAPABILITY,
  TEAM_CONTEXT_USAGE_CAPABILITY,
  AGENT_BACKGROUND_WORK_CAPABILITY,
  TEAM_USAGE_GROUPS_CAPABILITY,
  TEAM_USAGE_READ_FAILED_CAPABILITY,
  TEAM_USAGE_TERTIARY_CAPABILITY,
  AGENT_PENDING_RUNTIME_CAPABILITY,
  TEAM_UI_BLOCKS_CAPABILITY,
  TEAM_SUBAGENTS_CAPABILITY,
  TEAM_PROMPT_MULTI_SELECT_CAPABILITY,
  TEAM_VIDEO_GENERATION_CAPABILITY,
  TEAM_MEMORY_CHANGES_CAPABILITY,
  TEAM_UI_BLOCK_AUTO_ANSWER_CAPABILITY,
  TEAM_UI_BLOCK_VAULT_CAPABILITY,
  TEAM_UI_BLOCK_LOCATION_CAPABILITY,
  TEAM_NEAR_PAYMENT_CAPABILITY,
  SKILL_LEARNING_CAPABILITY,
  TEAM_PROMPT_DETAIL_CAPABILITY,
  QUEUE_HOLD_CAPABILITY,
  QUEUE_HOLD_SIGN_IN_CAPABILITY,
  AGENT_ERROR_LINK_CAPABILITY,
  TEAM_ATTACHMENT_DIMENSIONS_CAPABILITY,
];

export function eventEncodingKey(
  capabilities: ReadonlySet<string>,
  options: { preserveSemanticTags?: boolean },
): string {
  let key = `${eventProtocol(capabilities)}:${options.preserveSemanticTags === true}:`;
  for (const capability of EVENT_ENCODING_CAPABILITIES) key += capabilities.has(capability) ? "1" : "0";
  return key;
}
