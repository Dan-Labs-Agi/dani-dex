import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/teachDesktop";

export const messages = {
  "teachDesktop.title": "Insegna su questo computer",
  "teachDesktop.namePlaceholder": "Dai un nome al flusso di lavoro",
  "teachDesktop.start": "Avvia registrazione",
  "teachDesktop.stop": "Ferma e salva",
  "teachDesktop.cancel": "Annulla",
  "teachDesktop.tryAgain": "Riprova",
  "teachDesktop.recording": "Registrazione in corso. Passaggi: {count}",
  "teachDesktop.saved": "Passaggi salvati: {count}. La richiesta è nel campo del messaggio.",
  "teachDesktop.tooShort": "Non c’è nulla da salvare. Prima esegui l’attività nelle tue app.",
  "teachDesktop.secretNote": "Il testo digitato non viene mai salvato. I campi delle password sono oscurati.",
  "teachDesktop.denied":
    "Autorizza Dani in Impostazioni di Sistema > Privacy e Sicurezza > Accessibilità, poi riprova.",
  "teachDesktop.unsupported": "Solo l’app per Mac può registrare clic e digitazione.",
  "teachDesktop.error": "Impossibile registrare. Riprova.",
  "teachDesktop.request":
    "Crea una skill dal flusso di lavoro che ti ho appena mostrato, con il nome «{name}». Usa list_taught_workflows, poi draft_workflow_skill con l’ID del flusso. (workflowId: {id}).",
} as const satisfies PartialTranslation<typeof source>;
