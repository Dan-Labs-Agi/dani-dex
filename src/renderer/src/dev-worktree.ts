import { createSignal } from "solid-js";

interface DevWorktree {
  readonly branch: string | null;
  readonly color: string;
}

const [worktree, setWorktree] = createSignal<DevWorktree | null>(null);

const hot = import.meta.hot;
if (hot) {
  const apply = (next: DevWorktree) => {
    setWorktree(next);
    document.documentElement.style.setProperty("--dani-logo-dev", next.color);
  };
  hot.on("dani-dex:dev-worktree", apply);
  hot.send("dani-dex:dev-worktree-request");
  hot.dispose(() => hot.off("dani-dex:dev-worktree", apply));
}

export const devWorktree = worktree;
