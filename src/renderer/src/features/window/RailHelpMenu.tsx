import { HelpMenu, type HelpMenuNews, type HelpMenuProps } from "@dani-dex/ui/features/updates/HelpMenu";
import { whatsNewEntry } from "@dani-dex/ui/features/updates/whats-new";
import { createSignal } from "solid-js";
import { desktopAnalytics } from "../../analytics";
import { useI18n } from "../../i18n-context";
import { useCreditModels } from "../credits/credits-context";
import { openCreditPrices } from "../servers/credit-prices";
import { compareReleaseVersions } from "../updates/whats-new-history";
import { loadWhatsNewReleases } from "../updates/whats-new-releases";

type HelpLink = "changelog" | "guides" | "report-problem" | "feedback";

const HELP_NEWS_COUNT = 3;

interface RailHelpProps {
  version: string | null;
  onOpenWhatsNew: () => void;
  onOpenLink: (destination: HelpLink) => void;
  onOpenUrl: (url: string) => Promise<void>;
}

export function createRailHelp(props: RailHelpProps): HelpMenuProps {
  const i18n = useI18n();
  const creditModels = useCreditModels();
  const [news, setNews] = createSignal<readonly HelpMenuNews[]>([]);
  let newsLocale: string | null = null;
  const openLink = (destination: HelpLink) => {
    desktopAnalytics.track("help_link_opened", { destination });
    props.onOpenLink(destination);
  };
  let loadingLocale: string | null = null;

  async function loadNews() {
    const locale = i18n.locale();
    if (loadingLocale === locale || (news().length > 0 && newsLocale === locale)) return;
    loadingLocale = locale;
    if (newsLocale !== locale) setNews([]);
    try {
      const version = props.version;
      const releases = await loadWhatsNewReleases(AbortSignal.timeout(10_000), locale);
      if (loadingLocale !== locale) return;
      setNews(
        releases
          .filter((release) => !version || compareReleaseVersions(release.version, version) <= 0)
          .sort((a, b) => compareReleaseVersions(b.version, a.version))
          .flatMap((release) => {
            const note = release.groups[0]?.items[0];
            return note ? [{ headline: whatsNewEntry(note).headline, date: release.date }] : [];
          })
          .slice(0, HELP_NEWS_COUNT),
      );
      newsLocale = locale;
    } catch {
    } finally {
      if (loadingLocale === locale) loadingLocale = null;
    }
  }

  return {
    get news() {
      return news();
    },
    get creditModels() {
      return creditModels();
    },
    triggerClass: "window-rail-button",
    onOpen: () => void loadNews(),
    onOpenWhatsNew: () => props.onOpenWhatsNew(),
    onOpenChangelog: () => openLink("changelog"),
    onOpenGuides: () => openLink("guides"),
    onReportProblem: () => openLink("report-problem"),
    onSendFeedback: () => openLink("feedback"),
    onOpenCreditsExplainer: () => desktopAnalytics.track("help_link_opened", { destination: "credits-explainer" }),
    onOpenCreditPrices: () => openCreditPrices(props.onOpenUrl),
  };
}

export function RailHelpMenu(props: RailHelpProps) {
  return <HelpMenu {...createRailHelp(props)} />;
}
