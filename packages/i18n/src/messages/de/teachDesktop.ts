import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/teachDesktop";

export const messages = {
  "teachDesktop.title": "Auf diesem Computer zeigen",
  "teachDesktop.namePlaceholder": "Workflow benennen",
  "teachDesktop.start": "Aufnahme starten",
  "teachDesktop.stop": "Stoppen und speichern",
  "teachDesktop.cancel": "Abbrechen",
  "teachDesktop.tryAgain": "Erneut versuchen",
  "teachDesktop.recording": "Aufnahme läuft. Schritte: {count}",
  "teachDesktop.saved": "Gespeicherte Schritte: {count}. Die Anfrage steht in deinem Nachrichtenfeld.",
  "teachDesktop.tooShort": "Nichts zu speichern. Führe die Aufgabe zuerst in deinen Apps aus.",
  "teachDesktop.secretNote": "Eingetippter Text wird nie gespeichert. Passwortfelder werden maskiert.",
  "teachDesktop.denied":
    "Erlaube Dani den Zugriff unter Systemeinstellungen > Datenschutz & Sicherheit > Bedienungshilfen. Versuche es dann erneut.",
  "teachDesktop.unsupported": "Nur die Mac-App kann Klicks und Tastatureingaben aufzeichnen.",
  "teachDesktop.error": "Die Aufnahme war nicht möglich. Versuche es erneut.",
  "teachDesktop.request":
    "Erstelle aus dem soeben gezeigten Workflow eine Fähigkeit mit dem Namen „{name}“. Nutze list_taught_workflows und dann draft_workflow_skill mit der ID des Workflows. (workflowId: {id}).",
} as const satisfies PartialTranslation<typeof source>;
