import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/teachDesktop";

export const messages = {
  "teachDesktop.title": "Voordoen op deze computer",
  "teachDesktop.namePlaceholder": "Geef deze workflow een naam",
  "teachDesktop.start": "Opname starten",
  "teachDesktop.stop": "Stoppen en opslaan",
  "teachDesktop.cancel": "Annuleren",
  "teachDesktop.tryAgain": "Probeer opnieuw",
  "teachDesktop.recording": "Opname loopt. Stappen: {count}",
  "teachDesktop.saved": "Opgeslagen stappen: {count}. Het verzoek staat in het berichtveld.",
  "teachDesktop.tooShort": "Niets om op te slaan. Voer de taak eerst uit in je apps.",
  "teachDesktop.secretNote": "Getypte tekst wordt nooit opgeslagen. Wachtwoordvelden worden afgeschermd.",
  "teachDesktop.denied":
    "Geef Dani toegang via Systeeminstellingen > Privacy en beveiliging > Toegankelijkheid en probeer het opnieuw.",
  "teachDesktop.unsupported": "Klikken en typen opnemen kan alleen in de Mac-app.",
  "teachDesktop.error": "Opnemen is niet gelukt. Probeer het opnieuw.",
  "teachDesktop.request":
    "Maak een vaardigheid met de naam ‘{name}’ van de workflow die ik zojuist heb voorgedaan. Gebruik list_taught_workflows en daarna draft_workflow_skill met de ID van de workflow. (workflowId: {id}).",
} as const satisfies PartialTranslation<typeof source>;
