import { faqStructuredData, type LandingQuestion } from "./landing-faq";
import { DANI_DEX_ALTERNATE_DOWNLOAD_LINKS, DANI_DEX_DOWNLOAD_LINKS, DANI_DEX_LINKS } from "./landing-links";

export const DANI_DEX_SITE_URL = "https://dani.danlab.dev/";
export const DANI_DEX_SITE_TITLE = "dani-dex: Run a team of AI agents on your computer";
export const DANI_DEX_SITE_DESCRIPTION =
  "A free desktop app that runs AI agents as a team on your own computer, with the ChatGPT, Claude, Gemini or Grok plan you already pay for, or your own model.";
export const DANI_DEX_SOCIAL_IMAGE_URL = `${DANI_DEX_SITE_URL}openbot-social.png`;
export const DANI_DEX_X_HANDLE = "@dan2agi";
const DANI_DEX_X_URL = "https://x.com/dan2agi";
const DANI_DEX_REPOSITORY_URL = "https://github.com/Dan-Labs-Agi/dani-dex";
const DANI_DEX_PRODUCT_HUNT_URL = "https://www.producthunt.com/products/openbot-3";
const DANI_DEX_LICENSE_URL = "https://polyformproject.org/licenses/noncommercial/1.0.0/";
const DANI_DEX_ORGANIZATION_ID = `${DANI_DEX_SITE_URL}#organization`;
const DANI_DEX_WEBSITE_ID = `${DANI_DEX_SITE_URL}#website`;
const DANI_DEX_APPLICATION_ID = `${DANI_DEX_SITE_URL}#app`;
export const DANI_DEX_LOGO_URL = `${DANI_DEX_SITE_URL}icon-512x512.png`;
export const DANI_DEX_SOCIAL_IMAGE_ALT = "Meet dani-dex on a dark grid background";

export const DANI_DEX_SOCIAL_IMAGE_META = [
  { property: "og:image", content: DANI_DEX_SOCIAL_IMAGE_URL },
  { property: "og:image:type", content: "image/png" },
  { property: "og:image:width", content: "1600" },
  { property: "og:image:height", content: "900" },
  { property: "og:image:alt", content: DANI_DEX_SOCIAL_IMAGE_ALT },
] as const;

export const DANI_DEX_SOCIAL_IMAGE_TAGS = {
  openGraph: DANI_DEX_SOCIAL_IMAGE_META,
  twitter: [
    { name: "twitter:image", content: DANI_DEX_SOCIAL_IMAGE_URL },
    { name: "twitter:image:alt", content: DANI_DEX_SOCIAL_IMAGE_ALT },
  ],
} as const;

export interface PageSocialImage {
  path: string;
  alt: string;
}

export const DANI_DEX_LEGAL_SOCIAL_IMAGE: PageSocialImage = {
  path: "/social/legal.jpg",
  alt: "Plain terms. No surprises. dani-dex agents beside a paper map",
};

export function pageSocialImageMeta(image: PageSocialImage, siteUrl: string) {
  const url = new URL(image.path, siteUrl).toString();
  return {
    openGraph: [
      { property: "og:image", content: url },
      { property: "og:image:type", content: "image/jpeg" },
      { property: "og:image:width", content: "1600" },
      { property: "og:image:height", content: "900" },
      { property: "og:image:alt", content: image.alt },
    ],
    twitter: [
      { name: "twitter:image", content: url },
      { name: "twitter:image:alt", content: image.alt },
    ],
  } as const;
}

const DANI_DEX_PRODUCTION_HOSTS = new Set(["dani.danlab.dev", "api.openbot.run"]);

export function siteUrlForPage(pageUrl: URL): string {
  return DANI_DEX_PRODUCTION_HOSTS.has(pageUrl.hostname) ? DANI_DEX_SITE_URL : `${pageUrl.origin}/`;
}

export interface DaniDexApplicationFacts {
  version: string;
  screenshot: string;
}

export function daniDexSoftwareApplication(facts: DaniDexApplicationFacts) {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": DANI_DEX_APPLICATION_ID,
    name: "dani-dex",
    url: DANI_DEX_SITE_URL,
    image: DANI_DEX_SOCIAL_IMAGE_URL,
    description: DANI_DEX_SITE_DESCRIPTION,
    applicationCategory: "DeveloperApplication",
    applicationSubCategory: "AI agent app",
    operatingSystem: [
      "macOS 13 or later (Apple silicon or Intel)",
      "Windows 10 or later (x64)",
      "Linux (x64 or arm64)",
    ],
    downloadUrl: [
      DANI_DEX_DOWNLOAD_LINKS.macos,
      DANI_DEX_ALTERNATE_DOWNLOAD_LINKS.macos,
      DANI_DEX_DOWNLOAD_LINKS.windows,
      DANI_DEX_DOWNLOAD_LINKS.linux,
      DANI_DEX_ALTERNATE_DOWNLOAD_LINKS.linux,
    ].map((path) => new URL(path, DANI_DEX_SITE_URL).toString()),
    featureList: [
      "Runs Codex, Claude Code, Gemini (Antigravity), Grok and OpenCode agents",
      "Uses your ChatGPT, Claude, Google AI Pro or Ultra, or Grok plan",
      "Any OpenAI-compatible model server, also one on your own computer",
      "Agents that work as a team and keep their workspace and history",
      "Chats, files and workspaces stay on your computer",
      "iPhone and Android apps that connect to your own computer",
      "Free for noncommercial use",
    ],
    isAccessibleForFree: true,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
    softwareVersion: facts.version,
    screenshot: facts.screenshot,
    license: DANI_DEX_LICENSE_URL,
    publisher: { "@id": DANI_DEX_ORGANIZATION_ID },
    sameAs: [DANI_DEX_REPOSITORY_URL, DANI_DEX_X_URL, DANI_DEX_LINKS.linkedin, DANI_DEX_PRODUCT_HUNT_URL],
  } as const;
}

export type DaniDexSoftwareApplication = ReturnType<typeof daniDexSoftwareApplication>;

const DANI_DEX_ORGANIZATION = {
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": DANI_DEX_ORGANIZATION_ID,
  name: "dani-dex",
  url: DANI_DEX_SITE_URL,
  logo: DANI_DEX_LOGO_URL,
  sameAs: [DANI_DEX_REPOSITORY_URL, DANI_DEX_X_URL, DANI_DEX_LINKS.linkedin, DANI_DEX_PRODUCT_HUNT_URL],
} as const;

const DANI_DEX_WEBSITE = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": DANI_DEX_WEBSITE_ID,
  name: "dani-dex",
  url: DANI_DEX_SITE_URL,
  publisher: { "@id": DANI_DEX_ORGANIZATION_ID },
} as const;

export const DANI_DEX_SECURITY_HEADERS = {
  "Permissions-Policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
} as const;

export function daniDexRootHead(interLatinFont: string) {
  return {
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: DANI_DEX_SITE_TITLE },
      { name: "description", content: DANI_DEX_SITE_DESCRIPTION },
      { name: "application-name", content: "dani-dex" },
      { name: "color-scheme", content: "dark" },
      { name: "theme-color", content: "#1a1a1a" },
    ],
    links: [
      {
        rel: "preload",
        as: "font" as const,
        type: "font/woff2",
        href: interLatinFont,
        crossorigin: "anonymous" as const,
      },
      { rel: "icon", href: "/favicon.ico", sizes: "any" },
      { rel: "icon", href: "/favicon-32x32.png", type: "image/png", sizes: "32x32" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png", sizes: "180x180" },
      { rel: "manifest", href: "/site.webmanifest" },
    ],
  };
}

const DANI_DEX_HOME_SOCIAL_IMAGE: PageSocialImage = {
  path: "/social/home.jpg",
  alt: "Models come and go. Your team stays. dani-dex agents on a paper planet",
};

export interface HomePageHead {
  title: string;
  description: string;
  questions: readonly LandingQuestion[];
  path: string;
  openGraphLocale: string;
  alternates: readonly { hreflang: string; path: string }[];
}

export function daniDexHomeHead(application: DaniDexSoftwareApplication, siteUrl: string, page: HomePageHead) {
  const image = pageSocialImageMeta(DANI_DEX_HOME_SOCIAL_IMAGE, siteUrl);
  const url = new URL(page.path, DANI_DEX_SITE_URL).toString();
  const [fallback] = page.alternates;
  return {
    meta: [
      { title: page.title },
      { name: "description", content: page.description },
      { "script:ld+json": application },
      { "script:ld+json": DANI_DEX_ORGANIZATION },
      { "script:ld+json": DANI_DEX_WEBSITE },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "dani-dex" },
      { property: "og:locale", content: page.openGraphLocale },
      { property: "og:url", content: url },
      { property: "og:title", content: page.title },
      { property: "og:description", content: page.description },
      ...image.openGraph,
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: DANI_DEX_X_HANDLE },
      { name: "twitter:title", content: page.title },
      { name: "twitter:description", content: page.description },
      ...image.twitter,
      { "script:ld+json": faqStructuredData(page.questions) },
    ],
    links: [
      { rel: "canonical", href: url },
      ...page.alternates.map((alternate) => ({
        rel: "alternate",
        hreflang: alternate.hreflang,
        href: new URL(alternate.path, DANI_DEX_SITE_URL).toString(),
      })),
      ...(fallback
        ? [{ rel: "alternate", hreflang: "x-default", href: new URL(fallback.path, DANI_DEX_SITE_URL).toString() }]
        : []),
    ],
  };
}
