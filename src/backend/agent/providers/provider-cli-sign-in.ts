import { type ChildProcess, spawn } from "node:child_process";
import { agentProviderDescriptor } from "@dani-dex/contracts/ipc";
import { sourceText } from "@dani-dex/i18n/source";
import { Deferred, Effect, Fiber } from "effect";
import { type AgentCliInfo, cliSpawnTarget } from "../../process/cli";
import { stopProcessTree } from "../../process/windows-process-tree";
import type { AgentProvider } from "../../providers/agent-client";
import type { SignInRegion } from "../../providers/kimi/kimi-region";
import type { BuiltInProviderDriver } from "../../providers/provider-drivers";
import { captureBrowser } from "../browser/browser-capture";
import { CliCodeLoginFailed, type CliCodePrompt, PROMPT_TIMEOUT_MS } from "./cli-code-login";
import { CliLoginFailed, type CliLoginProcess } from "./cli-login-flow";
import { orNewSavedSignIn, waitForSignInProcess, watchSavedSignIn } from "./provider-status";

type CliSignInCommand = Extract<BuiltInProviderDriver["signIn"], { kind: "cli-command" }>["command"];

export const spawnCliSignIn = Effect.fnUntraced(function* (
  cli: AgentCliInfo,
  command: CliSignInCommand,
  region: SignInRegion,
  browser: Readonly<Record<string, string>>,
) {
  const { argv, savedSignIn } = command;
  const target = cliSpawnTarget(cli.executable, typeof argv === "function" ? yield* argv(cli, region) : argv);
  const env = { ...process.env, ...command.env(cli, region), ...browser };
  const watch = yield* watchSavedSignIn(savedSignIn?.(cli, env));
  const child = yield* Effect.acquireRelease(
    Effect.try({
      try: () =>
        spawn(target.command, target.args, {
          cwd: process.cwd(),
          env,
          stdio: command.failureText ? ["ignore", "pipe", "pipe"] : "ignore",
          shell: false,
          windowsHide: process.platform === "win32",
          windowsVerbatimArguments: target.windowsVerbatimArguments,
        }),
      catch: (cause) => new CliLoginFailed({ cause }),
    }),
    (child) => stopProcessTree(child).pipe(Effect.orDie),
  );
  return { child, done: orNewSavedSignIn(waitForSignInProcess(child, command), watch, undefined) };
});

export function capturedLinkSignIn(provider: AgentProvider): boolean {
  return process.platform === "win32" && agentProviderDescriptor(provider).windowsCodeSignIn === "link";
}

export const startCapturedLinkSignIn = Effect.fnUntraced(function* (cli: AgentCliInfo, command: CliSignInCommand) {
  const page = Deferred.makeUnsafe<string>();
  const browser = yield* captureBrowser((url) => {
    Deferred.doneUnsafe(page, Effect.succeed(url));
    return Promise.resolve();
  });
  const { child, done } = yield* spawnCliSignIn(cli, command, "global", browser);
  const waiting = yield* Effect.forkScoped(done);
  return linkSignIn(page, child, Fiber.join(waiting));
});

export function linkSignIn(
  page: Deferred.Deferred<string>,
  child: ChildProcess,
  done: CliLoginProcess["done"],
): CliLoginProcess {
  const noLink = () => new CliCodeLoginFailed({ cause: new Error(sourceText("error.provider.codeLoginNoLink")) });
  return {
    child,
    done,
    prompt: Effect.raceFirst(
      Deferred.await(page).pipe(Effect.map((verificationUrl): CliCodePrompt => ({ flow: "link", verificationUrl }))),
      done.pipe(
        Effect.as(null),
        Effect.mapError((cause) => new CliCodeLoginFailed({ cause })),
      ),
    ).pipe(
      Effect.timeoutOrElse({ duration: PROMPT_TIMEOUT_MS, orElse: () => Effect.fail(noLink()) }),
      Effect.tapError(() => stopProcessTree(child).pipe(Effect.ignore)),
    ),
    submit() {
      throw new Error(sourceText("error.provider.codeLoginNotWaiting"));
    },
  };
}
