import { Effect, Result } from "effect";
import { getCartesiaCallBatch, queueCartesiaCall } from "../../../src/main/voice/cartesia-telephony";

const credentials = {
  apiKey: process.env.CARTESIA_API_KEY ?? "",
  agentId: process.env.CARTESIA_AGENT_ID ?? "",
  fromNumberId: process.env.CARTESIA_FROM_NUMBER_ID ?? "",
};
const mode = process.argv[2];
if (mode !== "--dial-approved" && mode !== "--status") {
  process.stderr.write(
    "Use --dial-approved only for a consenting test number, or --status to inspect DANI_CALL_BATCH_ID.\n",
  );
  process.exit(2);
}
if (mode === "--dial-approved" && process.env.DANI_CALL_CONSENT !== "yes") {
  process.stderr.write("Set DANI_CALL_CONSENT=yes only after the recipient agrees to this AI test call.\n");
  process.exit(2);
}
const operation =
  mode === "--dial-approved"
    ? queueCartesiaCall(credentials, {
        phoneNumber: process.env.DANI_CALL_TO ?? "",
        goal: process.env.DANI_CALL_GOAL ?? "",
        approved: true,
      })
    : getCartesiaCallBatch(credentials, process.env.DANI_CALL_BATCH_ID ?? "");
const result = await Effect.runPromise(Effect.result(operation));
if (Result.isFailure(result)) {
  process.stderr.write(
    `Cartesia call operation failed: ${result.failure.code}. Do not retry an ambiguous dial; check the provider dashboard first.\n`,
  );
  process.exit(1);
}
process.stdout.write(`${JSON.stringify(result.success, null, 2)}\n`);
