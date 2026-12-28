import { toast } from "@dani-dex/ui";
import { GitHubStarToast } from "@dani-dex/ui/features/github-star/GitHubStarToast";
import { createSignal } from "solid-js";
import { appPort } from "../../app-port";

const STORAGE_KEY = "dani-dex:github-star-prompt";
const PROMPTED = "shown";
const SENDS_BEFORE_PROMPT = 3;
const QUIET_START_MS = 10 * 60_000;
const TOAST_ID = "github-star-prompt";

let shownThisSession = false;

export function githubStarPromptShownThisSession(): boolean {
  return shownThisSession;
}

export function noteAgentMessageSent(): void {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY) ?? "";
    if (saved === PROMPTED) return;
    const [count = 0, firstSentAt = 0] = saved.split(" ").map((part) => Number.parseInt(part, 10) || 0);
    const sent = count + 1;
    const startedAt = firstSentAt || Date.now();
    const due = sent >= SENDS_BEFORE_PROMPT && Date.now() - startedAt >= QUIET_START_MS;
    window.localStorage.setItem(STORAGE_KEY, due ? PROMPTED : `${sent} ${startedAt}`);
    if (!due) return;
  } catch {
    return;
  }
  shownThisSession = true;

  const [thanked, setThanked] = createSignal(false);
  const close = () => toast.dismiss(TOAST_ID);
  const star = () => {
    setThanked(true);
    void appPort().openExternal("github");
  };
  toast(() => <GitHubStarToast thanked={thanked()} onStar={star} onClose={close} />, {
    id: TOAST_ID,
    duration: Number.POSITIVE_INFINITY,
    unstyled: true,
    closeButton: false,
    class: "github-star-toast-host",
  });
}
