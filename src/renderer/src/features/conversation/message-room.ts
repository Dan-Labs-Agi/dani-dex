import { VIEW_TOP_GAP_PX } from "./answer-start";

const FOLLOW_DISTANCE_PX = 80;

type RoomStep = "follow" | "glide" | "align" | "stay";

function roomStep(view: {
  end: number;
  messageTop: number;
  scrollTop: number;
  entering: boolean;
  shifted: boolean;
}): RoomStep {
  if (view.end > view.messageTop + 1) return "follow";
  if (view.entering) return "glide";
  return view.shifted || view.messageTop - view.scrollTop > FOLLOW_DISTANCE_PX ? "align" : "stay";
}

export function createMessageRoom(deps: {
  scrollElement: () => HTMLElement | undefined;
  rowTop: (rowKey: string) => number | undefined;
}) {
  let sentRow: string | undefined;
  let roomRow: string | undefined;
  let messageTop: number | undefined;
  let entering = false;
  let shifted = false;

  function open(rowKey: string): void {
    sentRow = rowKey;
  }

  function close(): void {
    sentRow = undefined;
    roomRow = undefined;
    settle();
    hide();
  }

  function settle(): void {
    entering = false;
    shifted = false;
  }

  function hide(): void {
    if (messageTop !== undefined) deps.scrollElement()?.removeAttribute("data-room");
    messageTop = undefined;
  }

  function place(): void {
    if (sentRow === undefined && roomRow === undefined) return;
    const element = deps.scrollElement();
    if (!element?.clientHeight) return;
    if (sentRow !== undefined && deps.rowTop(sentRow) !== undefined) {
      roomRow = sentRow;
      sentRow = undefined;
      entering = true;
    }
    if (roomRow === undefined) return;
    const rowTop = deps.rowTop(roomRow);
    if (rowTop === undefined) {
      hide();
      return;
    }
    const top = Math.max(0, Math.round(rowTop) - VIEW_TOP_GAP_PX);
    if (top === messageTop) return;
    if (messageTop === undefined) entering = true;
    else if (element.scrollTop >= messageTop - 1) shifted = true;
    messageTop = top;
    element.style.setProperty("--chat-room-top", `${top}px`);
    element.setAttribute("data-room", "");
  }

  function step(): RoomStep {
    place();
    const element = deps.scrollElement();
    if (!element || messageTop === undefined) return "follow";
    const { scrollTop, scrollHeight, clientHeight } = element;
    return roomStep({ end: scrollHeight - clientHeight, messageTop, scrollTop, entering, shifted });
  }

  function answerTop(start: number | undefined): number | undefined {
    const element = deps.scrollElement();
    if (start === undefined || messageTop === undefined || !element) return start;
    return start < messageTop + element.clientHeight / 2 ? messageTop : start;
  }

  return { open, close, settle, place, step, answerTop };
}
