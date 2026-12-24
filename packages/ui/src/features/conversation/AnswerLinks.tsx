import { For, onSettled, Show, untrack } from "solid-js";
import { ScrollEdges } from "../../components/ScrollEdges";
import type { MessageCitation } from "../../data";
import { useText } from "../../text";
import { linkHost, linkPath } from "./answer-links";
import { MessageLinkIcon } from "./RichMessageText";

export function AnswerLinks(props: {
  links: MessageCitation[];
  opens: boolean;
  favicons: boolean;
  onOpenLink: (url: string) => void;
}) {
  const { t } = useText();
  let row: HTMLDivElement | undefined;

  onSettled(() => {
    if (!row || !untrack(() => props.opens)) return;
    const view = scrollView(row);
    const readerTop = view?.getBoundingClientRect().top ?? 0;
    const message = row.parentElement;
    if (!view || row.getBoundingClientRect().top >= readerTop) row.setAttribute("data-opening", "");
    else if (message && message.getBoundingClientRect().bottom > readerTop) view.scrollTop += row.offsetHeight;
  });

  return (
    <div class="message-answer-links" ref={(element) => (row = element)}>
      <div class="message-answer-links-panel">
        <p class="message-answer-links-title">{t("chat.answerLinks.title")}</p>
        <ScrollEdges axis="x" label={t("chat.answerLinks.title")}>
          <ul class="message-answer-links-list">
            <For each={props.links}>
              {(link) => (
                <li>
                  <a
                    class="message-citation-ref"
                    href={link.url}
                    title={link.url}
                    data-cuelume-navigate=""
                    data-cuelume-emphasis="subtle"
                    onClick={(event) => {
                      event.preventDefault();
                      props.onOpenLink(link.url);
                    }}
                  >
                    <MessageLinkIcon url={link.url} favicon={props.favicons} />
                    <span class="message-citation-ref-host" dir="ltr">
                      {linkHost(link.url)}
                      <Show when={!link.label}>
                        <span class="message-link-path">{linkPath(link.url)}</span>
                      </Show>
                    </span>
                    <Show when={link.label}>
                      <span class="message-citation-separator" aria-hidden="true">
                        ·
                      </span>
                      <span class="message-citation-ref-label" dir="auto">
                        {link.label}
                      </span>
                    </Show>
                  </a>
                </li>
              )}
            </For>
          </ul>
        </ScrollEdges>
      </div>
    </div>
  );
}

function scrollView(element: HTMLElement): HTMLElement | null {
  for (let parent = element.parentElement; parent; parent = parent.parentElement)
    if (/^(?:auto|scroll)$/u.test(getComputedStyle(parent).overflowY)) return parent;
  return null;
}
