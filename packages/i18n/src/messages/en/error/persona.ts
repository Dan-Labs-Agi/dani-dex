import { defineMessages } from "../../../message";

export const messages = defineMessages("error.persona", {
  "error.persona.unknown": "There is no persona called {id}.",
  "error.persona.startFailed": "The agent could not be created.",
  "error.persona.instructionsFailed":
    "The agent was created but its instructions could not be written, so it was removed again.",
  "error.persona.settingsFailed": "The agent was created but its settings could not be applied, so it was removed again.",
});
