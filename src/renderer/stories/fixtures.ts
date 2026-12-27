import type { PageRailProps } from "@dani-dex/ui/features/window/PageRail";

export * from "../src/preview/fixtures";

export const STORY_REPLY_QUOTE_BODY = [
  "## Launch plan",
  "",
  "I asked **Build** to run `bun run check` before the tag. See [the release guide](https://dani.danlab.dev/docs).",
  "",
  "- Tag `v0.47.0`",
  "- Publish <b>the notes</b>",
  "",
  "```bash",
  "bun run check",
  "```",
].join("\n");

export const STORY_ACCOUNT_MENU: PageRailProps["accountMenu"] = {
  account: { id: "person", email: "person@example.com", name: "Dani", avatarUrl: null },
  onSignOut: async () => undefined,
  help: {
    news: [],
    onOpenWhatsNew: () => undefined,
    onOpenChangelog: () => undefined,
    onOpenGuides: () => undefined,
    onReportProblem: () => undefined,
    onSendFeedback: () => undefined,
  },
};
