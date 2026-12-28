export interface KeepRule {
  why: string;
  patterns: readonly string[];
}

export const SKIP_PATHS: readonly RegExp[] = [
  /^scripts\/rebrand\//u,
  /^(?:docs\/)?(?:LICENSE|NOTICE|THIRD_PARTY_NOTICES)/u,
  /^(?:CHANGELOG\.md|docs\/CHANGELOG\.md)$/u,
  /^(?:vendor|packages\/whatsapp\/vendor|resources\/hermes-prebuilt|resources\/hermes-patches|patches)\//u,
  /^(?:src\/backend|apps\/[^/]+)\/migrations\/(?!registry\.ts$|migration\.ts$)/u,
  /^src\/backend\/released-schemas\//u,
  /^scripts\/(?:e2e\/releases\/released-schema-fixtures|checks\/released-schema-versions|checks\/frozen-migrations(?:\.test)?)\.ts$/u,
  /^packages\/contracts\/src\/team-protocol\/fixtures\//u,
  /^packages\/openbot-logging\//u,
  /^(?:bun\.lock|native-runtime\.lock\.json)$/u,
  /^apps\/landing\//u,
  /^scripts\/e2e\/releases\/release-upgrade-e2e\.ts$/u,
  /^mobile\/(?:apps\/mobile\/CHANGELOG\.md|scripts\/(?:check-frozen-migrations\.test|frozen-migrations|released-schema-fixtures)\.ts)$/u,
  /^marketplace\/production-catalog\/(?:README\.md|bundles\/)/u,
  /(?:^|\/)\.env\.(?!example$)[^/]+$/u,
  /(?:^|\/)routeTree\.gen\.ts$/u,
];

export const IDENTIFIERS_ONLY_PATHS: readonly RegExp[] = [
  /^(?:cloud|scripts\/hosting|build\/macos|build\/linux|\.github)\//u,
  /^build\/installer\.nsh$/u,
  /^apps\/(?:auth-api|site-router|status|slack-app|discord-app|telegram-app)\/(?:wrangler\.\w+|README\.md|LAUNCH\.md|\.env\.example)$/u,
];

export const KEEP: readonly KeepRule[] = [
  {
    why: "The release migrations are frozen and import these two names.",
    patterns: ["\\bOpenBotMigration\\b"],
  },
  {
    why: "Old names that the code accepts on purpose.",
    patterns: [
      '"openbot", "openbot_browser"',
      "\\.openbot-build/\\n(?=\\.dani-build/)",
      "openbot or openbot_browser in place",
      '"openbot\\.remember", "mcp__openbot__remember"',
    ],
  },
  {
    why: "Files that are in the data folder of a user.",
    patterns: [
      "\\.?\\bopenbot-[\\w-]+-v(?:\\d+|\\.|\\$\\{)[\\w.]*",
      "\\bopenbot-(?!database|workflow|tenant)[\\w-]+\\.(?:json|bin|sqlite)\\b",
      "\\bopenbot-(?:claude-history|confined|agent-pictures|backdrops)\\b[\\w-]*",
      "\\bopenbot\\.db\\b",
      "\\.openbot-(?:managed|transfer|stage|staged|staging|backup|previous|keys|keyring|disabled|removed|replaced|restore)\\b",
      "\\.openbot-(?=[\"'`$])",
    ],
  },
  {
    why: "Keys that the app or a web page stored: local storage, credential store, browser partitions.",
    patterns: [
      "\\bopenbot:[\\w:-]+",
      "\\bopenbot\\.(?:appearance|transparentWindow|themePalette|chatBackground\\w*|interfaceFont|codeFont|web|mobile|workspace|session|device|server|analytics|watch|extension|host|agent|messaging|pi|client|remote|browser)\\b",
      "(?<!\\.)\\bopenbot-(?:browser|recorder|video|sign-in|persistence)\\b[\\w-]*",
      "\\bopenbotChat\\b",
      "\\bopenbot-x-outbox\\b(?!-)",
      "\\bopenbot-thread-",
      "\\bopenbot-attachments\\b",
    ],
  },
  {
    why: "Ids that saved agents, skills and catalogs refer to.",
    patterns: [
      "\\bopenbot-(?:site-hosting|skill-creator|data|computer-use|github)\\b(?![-.]\\w)",
      "\\bopenbot-curated-[\\w-]*",
      "\\bopenbot-production-catalog\\b(?!-)",
      "\\bopenbot-fork\\b",
      "\\bopenbot-kling-omni\\b",
      "\\bopenbot-(?:agent-import|instance-transfer)\\b",
      "\\bopenbot\\.workflow\\b",
      "\\bopenbot-\\$\\{(?:MODEL\\.id|request\\.model|id)\\}",
    ],
  },
  {
    why: "Saved agent pages call this interface.",
    patterns: [
      "\\bopenbotPage\\b",
      "\\bopenbot-(?:bubbles|backdrop-for|theme|visual-bootstrap)\\b",
      "\\bopenbot/notifications/",
    ],
  },
  {
    why: "Tags in the prompt that the pinned Hermes patch and old chats read.",
    patterns: [
      "\\bopenbot-developer-instructions\\b",
      "\\bopenbot_(?:saved|section|agent_instructions|turn_style|steer|goal|background_wake|session_reload|lost_background_work)\\w*",
      "openbot\\[-_\\]",
    ],
  },
  {
    why: "The app id is the identity for updates, macOS permissions and associated domains.",
    patterns: ["\\bapp\\.openbot\\.[\\w.-]+"],
  },
  {
    why: "Link schemes that the operating system, the phone app and the pages know.",
    patterns: [
      "\\bopenbot:(?=//|[\"'`/|[(\\]])",
      "\\bopenbot-(?:app|attachment|avatar|visual|server-logo|remote-(?:attachment|avatar|visual|server-logo))\\b(?![-.]\\w)",
    ],
  },
  {
    why: "Names in the network protocol between apps, hosts, phones and the relay.",
    patterns: [
      "\\bopenbot-(?:team|remote|credits|watch|events|webrtc|signal|auth|web|company|token|handoff)\\b[\\w.-]*",
      "\\bopenbot-\\w+-route\\b[\\w-]*",
      "\\bopenbot-(?:signature|event|timestamp|delivery-id|setup)\\b(?!-v|-test)",
      "\\bopenbot-(?:moonlight|clipboard|paste|ice-helper|setup-test|source)\\b[\\w.-]*",
      "-openbot(?:\\.patch|-source)\\b",
      "(?:__|\\b)openbotRemote(?:Viewer)?\\b",
      "\\bopenbot-(?:task|warm|mech|bubble|press)\\.wav\\b",
      "\\bopenbot-gateway\\b(?!-)",
      "\\bopenbot/(?:auth-access-token|company-sign-in|feedback-owner)[\\w/-]*",
      "\\bopenbot live activity\\b|\\bopenbot push notification\\b",
      "\\bopenbot-feedback-owner\\b",
      "\\brequiresOpenBot\\b",
    ],
  },
  {
    why: "Cloudflare, Docker, systemd and server names.",
    patterns: [
      "\\bopenbot-(?:sites|skills|avatars|pool|email-relay|media-gateway|status-probe|status-check|account-api|company|cloudflare-preview|laser-flow|worker-secrets|run|kit)\\b[\\w.-]*",
      "\\bopenbot-(?:hosted|update|server|boat|container|docker|instance|firewall|egress|logrotate|rsyslog|sysctl|host|relaunch|desktop|seccomp|cli|pre-stop|keyring|coturn|turnserver|operator|move|upgrade|hardening|umbrel|vps|image|tenant|signing|entitlements|verify|menu|rc|autoinstall)\\b[\\w.@-]*",
      "\\b(?:docker|lxcfs|umbrel)-openbot\\b",
      "/openbot/",
      "\\bopenbot-(?:<|\\$\\{options\\.appVariant\\})",
      "\\bopenbot-(?:task|execution|starter|phone-stats)\\b[\\w-]*",
      "\\bopenbot-remote_[\\w-]*",
      "\\bopenbot-logo\\.png\\b",
      "\\bopenbotVersion\\b",
      "\\bVITE_OPENBOT_\\w+",
      "\\bopenbot\\.(?:service|apparmor|pid|conf|desktop)\\b[\\w.]*",
    ],
  },
  {
    why: "Host names. The owner must decide each one.",
    patterns: ["(?:[\\w-]+\\.)*\\bopenbot\\.(?:run|site|test|invalid|local|app|open|example)\\b[\\w./-]*"],
  },
  {
    why: "Accounts and repositories on other sites.",
    patterns: [
      "@[oO]pen[bB]ot_\\b",
      "\\bopenbotgit\\b",
      "\\bOpenBotGit\\b",
      "\\bmeetOpenBot\\b",
      "\\bopenbot_(?![a-z])",
      "\\bopenbot/(?:skills|demo|openbot)\\b",
      "\\bproducts/openbot-3\\b",
      "\\bopenbot-domain-verification\\b",
    ],
  },
  {
    why: "Addresses of pages on the website.",
    patterns: [
      "\\b(?:install-openbot-vps|is-openbot-open-source|wtf-is-openbot|introducing-openbot|write-a-guide-for-openbot|openbot-vs-grokbot|openbot-101|openbot-hosted-servers|openbot-marketplace|openbot-open-source|openbot-cla|openbot-social)\\b[\\w.-]*",
    ],
  },
  {
    why: "Billing records in Stripe and servers that a customer pays for.",
    patterns: ["\\bopenbot-(?:invite|customer|credit|storage|coupon)-[\\w-]*(?=\\$)", "\\bopenbot-\\$\\{plan\\}"],
  },
];

export const TOOL_WITHOUT_UNDERSCORE = ["remember"];
