import type { TranslatedLocale } from "./locale";
import type { PartialTranslation } from "./message";
import { type AppMobileMessages, enMobile } from "./messages/en/mobile";

type MobileCatalog = PartialTranslation<AppMobileMessages>;

const loaders: Record<Exclude<TranslatedLocale, "en">, () => Promise<MobileCatalog>> = {
  ar: () => import("./messages/ar/mobile").then((catalog) => catalog.arMobile),
  de: () => import("./messages/de/mobile").then((catalog) => catalog.deMobile),
  es: () => import("./messages/es/mobile").then((catalog) => catalog.esMobile),
  fr: () => import("./messages/fr/mobile").then((catalog) => catalog.frMobile),
  he: () => import("./messages/he/mobile").then((catalog) => catalog.heMobile),
  it: () => import("./messages/it/mobile").then((catalog) => catalog.itMobile),
  ja: () => import("./messages/ja/mobile").then((catalog) => catalog.jaMobile),
  ko: () => import("./messages/ko/mobile").then((catalog) => catalog.koMobile),
  nl: () => import("./messages/nl/mobile").then((catalog) => catalog.nlMobile),
  pl: () => import("./messages/pl/mobile").then((catalog) => catalog.plMobile),
  pt: () => import("./messages/pt/mobile").then((catalog) => catalog.ptMobile),
  ru: () => import("./messages/ru/mobile").then((catalog) => catalog.ruMobile),
  tr: () => import("./messages/tr/mobile").then((catalog) => catalog.trMobile),
  zh: () => import("./messages/zh/mobile").then((catalog) => catalog.zhMobile),
};

const loaded = new Map<TranslatedLocale, MobileCatalog>([["en", enMobile]]);

export function mobileCatalog(locale: TranslatedLocale): MobileCatalog | undefined {
  return loaded.get(locale);
}

export async function loadMobileLocale(locale: TranslatedLocale): Promise<void> {
  if (locale === "en" || loaded.has(locale)) return;
  loaded.set(locale, await loaders[locale]());
}
