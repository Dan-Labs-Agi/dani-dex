export interface IosApp {
  name: string;
  bundle: string;
  /** Where the app is on the phone, such as `/private/var/containers/Bundle/Application/<id>/Maps.app`. */
  path: string;
}

/** `bundle` is null for an app that is not in the list, or that could be one of several. */
export interface FrontApp {
  name: string;
  bundle: string | null;
}

const words = (value: unknown, key: string): string => {
  const found = typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : null;
  return typeof found === "string" ? found : "";
};

function parsed(json: string | null): unknown {
  try {
    return json === null ? null : JSON.parse(json);
  } catch {
    return null;
  }
}

/** Null when iOS gave no list, or an empty one. */
export function installedApps(json: string | null): IosApp[] | null {
  const list = parsed(json);
  if (!Array.isArray(list)) return null;
  const apps = list
    .map((app) => ({ name: words(app, "name"), bundle: words(app, "bundle"), path: words(app, "path") }))
    .filter((app) => app.name && app.bundle);
  return apps.length ? apps : null;
}

/** `/a/Maps.app/Maps` and `/private/a/Maps.app/` are the same app. */
const place = (path: string) => path.replace(/^(file:\/\/)?(\/private)?/, "").replace(/(\.app)(\/.*)?$/, "$1");
const only = <T>(found: T[]): T | null => (found.length === 1 ? (found[0] as T) : null);

/**
 * The app in front. iOS gives its executable, as a path or as a name only, and a name that can be the
 * bundle identifier.
 */
export function findFront(json: string | null, installed: readonly IosApp[] | null): FrontApp | null {
  const front = parsed(json);
  const executable = words(front, "executable");
  const name = words(front, "name") || (executable.split("/").at(-1) ?? "");
  if (!name) return null;
  const apps = installed ?? IOS_APPS.map(([label, bundle]): IosApp => ({ name: label, bundle, path: "" }));
  const file = executable.split("/").at(-1);
  const app =
    only(apps.filter((known) => known.path && executable.includes("/") && place(known.path) === place(executable))) ??
    only(apps.filter((known) => known.bundle === name)) ??
    only(apps.filter((known) => known.name === name)) ??
    only(apps.filter((known) => file && known.path && place(known.path).endsWith(`/${file}.app`)));
  return app ? { name: app.name, bundle: app.bundle } : { name, bundle: null };
}

/**
 * Apps that Dash can open when iOS gives no list: name and bundle identifier. Payment apps are left
 * out. One that is not installed does not open.
 */
export const IOS_APPS: ReadonlyArray<[string, string]> = [
  ["App Store", "com.apple.AppStore"],
  ["Books", "com.apple.iBooks"],
  ["Calculator", "com.apple.calculator"],
  ["Calendar", "com.apple.mobilecal"],
  ["Camera", "com.apple.camera"],
  ["Clock", "com.apple.mobiletimer"],
  ["Compass", "com.apple.compass"],
  ["Contacts", "com.apple.MobileAddressBook"],
  ["FaceTime", "com.apple.facetime"],
  ["Files", "com.apple.DocumentsApp"],
  ["Find My", "com.apple.findmy"],
  ["Fitness", "com.apple.Fitness"],
  ["Freeform", "com.apple.freeform"],
  ["Health", "com.apple.Health"],
  ["Home", "com.apple.Home"],
  ["Mail", "com.apple.mobilemail"],
  ["Maps", "com.apple.Maps"],
  ["Measure", "com.apple.measure"],
  ["Messages", "com.apple.MobileSMS"],
  ["Music", "com.apple.Music"],
  ["News", "com.apple.news"],
  ["Notes", "com.apple.mobilenotes"],
  ["Phone", "com.apple.mobilephone"],
  ["Photos", "com.apple.mobileslideshow"],
  ["Podcasts", "com.apple.podcasts"],
  ["Reminders", "com.apple.reminders"],
  ["Safari", "com.apple.mobilesafari"],
  ["Settings", "com.apple.Preferences"],
  ["Shortcuts", "com.apple.shortcuts"],
  ["Stocks", "com.apple.stocks"],
  ["Tips", "com.apple.tips"],
  ["Translate", "com.apple.Translate"],
  ["TV", "com.apple.tv"],
  ["Voice Memos", "com.apple.VoiceMemos"],
  ["Weather", "com.apple.weather"],
  ["Chrome", "com.google.chrome.ios"],
  ["Discord", "com.hammerandchisel.discord"],
  ["Facebook", "com.facebook.Facebook"],
  ["Gmail", "com.google.Gmail"],
  ["Google", "com.google.GoogleMobile"],
  ["Google Calendar", "com.google.calendar"],
  ["Google Drive", "com.google.Drive"],
  ["Google Maps", "com.google.Maps"],
  ["Google Photos", "com.google.photos"],
  ["Instagram", "com.burbn.instagram"],
  ["LinkedIn", "com.linkedin.LinkedIn"],
  ["Messenger", "com.facebook.Messenger"],
  ["Netflix", "com.netflix.Netflix"],
  ["Outlook", "com.microsoft.Office.Outlook"],
  ["Pinterest", "pinterest"],
  ["Reddit", "com.reddit.Reddit"],
  ["Signal", "org.whispersystems.signal"],
  ["Slack", "com.tinyspeck.chatlyio"],
  ["Snapchat", "com.toyopagroup.picaboo"],
  ["Spotify", "com.spotify.client"],
  ["Teams", "com.microsoft.skype.teams"],
  ["Telegram", "ph.telegra.Telegraph"],
  ["Threads", "com.burbn.barcelona"],
  ["TikTok", "com.zhiliaoapp.musically"],
  ["Waze", "com.waze.iphone"],
  ["WhatsApp", "net.whatsapp.WhatsApp"],
  ["X", "com.atebits.Tweetie2"],
  ["YouTube", "com.google.ios.youtube"],
  ["YouTube Music", "com.google.ios.youtubemusic"],
  ["Zoom", "us.zoom.videomeetings"],
];
