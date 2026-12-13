import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/teachDesktop";

export const messages = {
  "teachDesktop.title": "Enseigner sur cet ordinateur",
  "teachDesktop.namePlaceholder": "Nommez ce flux de travail",
  "teachDesktop.start": "Lancer l’enregistrement",
  "teachDesktop.stop": "Arrêter et enregistrer",
  "teachDesktop.cancel": "Annuler",
  "teachDesktop.tryAgain": "Réessayer",
  "teachDesktop.recording": "Enregistrement en cours. Étapes : {count}",
  "teachDesktop.saved": "Étapes enregistrées : {count}. La demande est dans votre zone de saisie.",
  "teachDesktop.tooShort": "Rien à enregistrer. Effectuez d’abord la tâche dans vos applications.",
  "teachDesktop.secretNote": "Le texte saisi n’est jamais enregistré. Les champs de mot de passe sont masqués.",
  "teachDesktop.denied":
    "Autorisez Dani dans Réglages Système > Confidentialité et sécurité > Accessibilité, puis réessayez.",
  "teachDesktop.unsupported": "Seule l’app Mac peut enregistrer les clics et la saisie.",
  "teachDesktop.error": "Impossible d’enregistrer. Réessayez.",
  "teachDesktop.request":
    "Créez une compétence nommée « {name} » à partir du flux de travail que je viens de montrer. Utilisez list_taught_workflows, puis draft_workflow_skill avec l’identifiant du flux de travail. (workflowId: {id}).",
} as const satisfies PartialTranslation<typeof source>;
