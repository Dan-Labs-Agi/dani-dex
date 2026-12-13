import { defineMessages } from "../../message";

export const messages = defineMessages("teachDesktop", {
  "teachDesktop.title": "Teach on this computer",
  "teachDesktop.namePlaceholder": "Name this workflow",
  "teachDesktop.start": "Start recording",
  "teachDesktop.stop": "Stop and save",
  "teachDesktop.cancel": "Cancel",
  "teachDesktop.tryAgain": "Try again",
  "teachDesktop.recording": "Recording, {count} steps",
  "teachDesktop.saved": "Saved {count} steps. The request is in your message box.",
  "teachDesktop.tooShort": "Nothing to save. Do the task in your apps first.",
  "teachDesktop.secretNote": "Typed text is never saved. Password fields are masked.",
  "teachDesktop.denied": "Allow Dani in System Settings > Privacy & Security > Accessibility, then try again.",
  "teachDesktop.unsupported": "Desktop recording requires macOS or a supported Linux session.",
  "teachDesktop.error": "Could not record. Try again.",
  "teachDesktop.request":
    "Create a skill from my desktop recording, {name}. Use draft_workflow_skill with workflowId {id}, review the draft, and save it as a skill.",
});
