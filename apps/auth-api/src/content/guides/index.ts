import type { ArticleBody } from "../body";
import { AgenticAIDefinition } from "./agentic-ai-definition";
import { AIAgentProductivity } from "./ai-agent-productivity";
import { AIAgentWorkflow } from "./ai-agent-workflow";
import { AIAgentWorkflows } from "./ai-agent-workflows";
import { AIAgentsExamples } from "./ai-agents-examples";
import { AIAgentsVsAgenticAI } from "./ai-agents-vs-agentic-ai";
import { AITeammatesVsAIChatbots } from "./ai-teammates-vs-ai-chatbots";
import { AIWorkspaceVsChat } from "./ai-workspace-vs-chat";
import { FixAgentErrors } from "./fix-agent-errors";
import { ImportGrokBotAgents } from "./import-grok-bot-agents";
import { ImportHermesAgents } from "./import-hermes-agents";
import { InstallDaniDexVPS } from "./install-openbot-vps";
import { IsDaniDexOpenSource } from "./is-openbot-open-source";
import { DaniDex101 } from "./openbot-101";
import { DaniDexHostedServers } from "./openbot-hosted-servers";
import { DaniDexMarketplace } from "./openbot-marketplace";
import { WhatAreAIAgents } from "./what-are-ai-agents";
import { WtfIsDaniDex } from "./wtf-is-openbot";

export const GUIDE_BODIES: Readonly<Record<string, ArticleBody>> = {
  "is-openbot-open-source": IsDaniDexOpenSource,
  "fix-agent-errors": FixAgentErrors,
  "ai-agent-workflows": AIAgentWorkflows,
  "ai-agent-productivity": AIAgentProductivity,
  "ai-agent-workflow": AIAgentWorkflow,
  "ai-teammates-vs-ai-chatbots": AITeammatesVsAIChatbots,
  "ai-workspace-vs-chat": AIWorkspaceVsChat,
  "install-openbot-vps": InstallDaniDexVPS,
  "import-hermes-agents": ImportHermesAgents,
  "import-grok-bot-agents": ImportGrokBotAgents,
  "ai-agents-examples": AIAgentsExamples,
  "ai-agents-vs-agentic-ai": AIAgentsVsAgenticAI,
  "agentic-ai-definition": AgenticAIDefinition,
  "what-are-ai-agents": WhatAreAIAgents,
  "openbot-101": DaniDex101,
  "openbot-hosted-servers": DaniDexHostedServers,
  "openbot-marketplace": DaniDexMarketplace,
  "wtf-is-openbot": WtfIsDaniDex,
};
