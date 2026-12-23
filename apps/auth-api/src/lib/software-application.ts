import { version } from "../../../../package.json";
import channelScreenshot from "../content/guides/media/openbot-101/a-channel.webp";
import { DANI_DEX_SITE_URL, daniDexSoftwareApplication } from "./site-metadata";

export const DANI_DEX_SOFTWARE_APPLICATION = daniDexSoftwareApplication({
  version,
  screenshot: new URL(channelScreenshot, DANI_DEX_SITE_URL).toString(),
});
