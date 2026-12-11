import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/teachDesktop";

export const messages = {
  "teachDesktop.title": "Pokaż na tym komputerze",
  "teachDesktop.namePlaceholder": "Nazwij ten przepływ pracy",
  "teachDesktop.start": "Rozpocznij nagrywanie",
  "teachDesktop.stop": "Zatrzymaj i zapisz",
  "teachDesktop.cancel": "Anuluj",
  "teachDesktop.tryAgain": "Spróbuj ponownie",
  "teachDesktop.recording": "Nagrywanie trwa. Kroki: {count}",
  "teachDesktop.saved": "Zapisane kroki: {count}. Prośba jest w polu wiadomości.",
  "teachDesktop.tooShort": "Nie ma nic do zapisania. Najpierw wykonaj zadanie w swoich aplikacjach.",
  "teachDesktop.secretNote": "Wpisywany tekst nigdy nie jest zapisywany. Pola haseł są maskowane.",
  "teachDesktop.denied":
    "Zezwól Dani na dostęp w Ustawieniach systemowych > Prywatność i ochrona > Dostępność, a następnie spróbuj ponownie.",
  "teachDesktop.unsupported": "Kliknięcia i wpisywanie można nagrywać tylko w aplikacji na Maca.",
  "teachDesktop.error": "Nie udało się nagrać. Spróbuj ponownie.",
  "teachDesktop.request":
    "Utwórz umiejętność o nazwie „{name}” z przepływu pracy, który przed chwilą Ci pokazałem. Użyj list_taught_workflows, a następnie draft_workflow_skill z identyfikatorem przepływu. (workflowId: {id}).",
} as const satisfies PartialTranslation<typeof source>;
