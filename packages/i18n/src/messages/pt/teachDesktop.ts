import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/teachDesktop";

export const messages = {
  "teachDesktop.title": "Ensinar neste computador",
  "teachDesktop.namePlaceholder": "Dê um nome a este fluxo de trabalho",
  "teachDesktop.start": "Iniciar gravação",
  "teachDesktop.stop": "Parar e salvar",
  "teachDesktop.cancel": "Cancelar",
  "teachDesktop.tryAgain": "Tentar de novo",
  "teachDesktop.recording": "Gravando. Etapas: {count}",
  "teachDesktop.saved": "Etapas salvas: {count}. A solicitação está no campo de mensagem.",
  "teachDesktop.tooShort": "Não há nada para salvar. Primeiro, execute a tarefa nos seus apps.",
  "teachDesktop.secretNote": "O texto digitado nunca é salvo. Os campos de senha são ocultados.",
  "teachDesktop.denied":
    "Permita o acesso do Dani em Ajustes do Sistema > Privacidade e Segurança > Acessibilidade e tente de novo.",
  "teachDesktop.unsupported": "Só o app para Mac pode gravar cliques e digitação.",
  "teachDesktop.error": "Não foi possível gravar. Tente de novo.",
  "teachDesktop.request":
    "Crie uma habilidade chamada “{name}” a partir do fluxo de trabalho que acabei de ensinar. Use list_taught_workflows e depois draft_workflow_skill com o ID do fluxo. (workflowId: {id}).",
} as const satisfies PartialTranslation<typeof source>;
