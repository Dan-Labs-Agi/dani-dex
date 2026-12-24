import type { AppMessages, AppTextKey } from "@dani-dex/i18n";
import { Button, Plus, Trash2 } from "@dani-dex/ui";
import { createMemo, createSignal, For, onSettled } from "solid-js";
import { useText } from "../../text";
import { prefersReducedMotion } from "../../utils";

interface SampleMemory {
  text: AppTextKey;
  origin: "automatic" | "manual";
}

const SAMPLE_MEMORIES: SampleMemory[] = [
  { text: "memory.sample.updates", origin: "automatic" },
  { text: "memory.sample.scripts", origin: "manual" },
  { text: "memory.sample.brief", origin: "automatic" },
  { text: "memory.sample.confirm", origin: "manual" },
];

const STEP_MS = 3000;
const CYCLE = SAMPLE_MEMORIES.length + 1;
const DAY_MS = 86_400_000;

const LEARNS_TEXT = {
  agent: "memory.emptyLearnsAgent",
  channel: "memory.emptyLearnsChannel",
} as const satisfies Record<"agent" | "channel", keyof AppMessages>;

export interface AgentMemoriesEmptyProps {
  ownerNoun: "agent" | "channel";
  ownerLabel: string;
  addDisabled: boolean;
  onAdd: () => void;
}

export function AgentMemoriesEmpty(props: AgentMemoriesEmptyProps) {
  const { t } = useText();
  const [step, setStep] = createSignal(0);
  const [still, setStill] = createSignal(false);
  onSettled(() => {
    if (prefersReducedMotion()) {
      setStill(true);
      setStep(SAMPLE_MEMORIES.length - 1);
      return;
    }
    const timer = window.setInterval(() => setStep((value) => value + 1), STEP_MS);
    return () => window.clearInterval(timer);
  });

  const position = () => step() % CYCLE;
  const shown = createMemo(() => {
    const cycle = Math.floor(step() / CYCLE);
    return SAMPLE_MEMORIES.slice(0, Math.min(position() + 1, SAMPLE_MEMORIES.length))
      .map((memory, index) => ({ key: `${cycle}-${index}`, memory, index }))
      .reverse();
  });

  return (
    <div class="agent-memories-empty" data-still={still() ? "" : undefined}>
      <ul
        class="agent-memory-list agent-memories-empty-list"
        aria-hidden="true"
        data-clearing={position() === SAMPLE_MEMORIES.length ? "" : undefined}
      >
        <For each={shown()} keyed={(item) => item.key}>
          {(item, age) => (
            <li class="agent-memories-empty-item" data-age={Math.min(age(), 3)}>
              <SampleRow memory={item().memory} age={SAMPLE_MEMORIES.length - 1 - item().index} />
            </li>
          )}
        </For>
      </ul>
      <div class="agent-memories-empty-pitch">
        <h3 class="agent-memories-empty-title">
          <span class="agent-memories-empty-lead">{t("memory.emptyLead")}</span>
          <span>{t("memory.emptyTitle")}</span>
        </h3>
        <p class="agent-memories-empty-lines">
          <span>{t(LEARNS_TEXT[props.ownerNoun], { name: props.ownerLabel })}</span>
          <span>{t("memory.emptyAddOwn")}</span>
        </p>
        <Button class="agent-memories-empty-action" disabled={props.addDisabled} onClick={() => props.onAdd()}>
          <Plus />
          {t("memory.add")}
        </Button>
      </div>
    </div>
  );
}

function SampleRow(props: { memory: SampleMemory; age: number }) {
  const { t, format } = useText();
  const date = () => format.date(new Date(Date.now() - props.age * DAY_MS), { dateStyle: "medium" });
  return (
    <span class="agent-memory-row agent-memories-empty-row">
      <span class="ui-button ui-button-variant-ghost ui-button-size-default agent-memory-row-main">
        <span class="agent-memory-text">{t(props.memory.text)}</span>
        <span class="agent-memory-meta">
          {props.memory.origin === "automatic" ? t("memory.learned") : t("memory.manual")}
          {" · "}
          {date()}
        </span>
      </span>
      <span class="ui-button ui-button-variant-destructive-ghost ui-button-size-icon-sm ui-icon-button agent-memory-delete-button">
        <Trash2 />
      </span>
    </span>
  );
}
