import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/teachDesktop";

export const messages = {
  "teachDesktop.title": "Enseñar en este equipo",
  "teachDesktop.namePlaceholder": "Nombra este flujo de trabajo",
  "teachDesktop.start": "Iniciar grabación",
  "teachDesktop.stop": "Detener y guardar",
  "teachDesktop.cancel": "Cancelar",
  "teachDesktop.tryAgain": "Reintentar",
  "teachDesktop.recording": "Grabando. Pasos: {count}",
  "teachDesktop.saved": "Pasos guardados: {count}. La solicitud está en tu cuadro de mensaje.",
  "teachDesktop.tooShort": "No hay nada que guardar. Primero haz la tarea en tus aplicaciones.",
  "teachDesktop.secretNote": "El texto que escribes nunca se guarda. Los campos de contraseña se ocultan.",
  "teachDesktop.denied":
    "Da permiso a Dani en Ajustes del Sistema > Privacidad y seguridad > Accesibilidad y vuelve a intentarlo.",
  "teachDesktop.unsupported": "Solo la app para Mac puede grabar los clics y las pulsaciones de teclas.",
  "teachDesktop.error": "No se pudo grabar. Inténtalo de nuevo.",
  "teachDesktop.request":
    "Crea una habilidad a partir del flujo de trabajo que acabo de enseñar, con el nombre «{name}». Usa list_taught_workflows y después draft_workflow_skill con el ID del flujo. (workflowId: {id}).",
} as const satisfies PartialTranslation<typeof source>;
