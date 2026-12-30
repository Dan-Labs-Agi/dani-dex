/** The agent's twelve actions. Coordinates are normalised to 0..1000 of the screenshot. */
export type Direction = "up" | "down" | "left" | "right";

export type Action =
  | { type: "click" | "doubleTap" | "longPress"; x: number; y: number }
  | { type: "drag"; x1: number; y1: number; x2: number; y2: number }
  | { type: "inputText"; text: string }
  | { type: "scroll"; direction: Direction }
  | { type: "back" | "home" | "enter" | "wait" }
  /** Ends the task with a reply to the user. Not executed on the device. */
  | { type: "answer"; text: string }
  /** Ends the task as complete or infeasible. Not executed on the device. */
  | { type: "status"; complete: boolean };

export const isTerminal = (action: Action) => action.type === "answer" || action.type === "status";

export class InvalidAction extends Error {}
