/**
 * Runs the Gmail first-profile pipeline outside the app.
 *
 *   bun run scripts/gmail-profile.ts --mbox ~/Downloads/Takeout/Mail/All.mbox --prepare ./out
 *   bun run scripts/gmail-profile.ts --mbox ... --answers ./out --out ./out
 *
 * `--prepare` writes the digest and the two prompts, so a model (or a person) can answer them.
 * `--answers <dir>` reads `facts.txt` and `profile.txt` from that directory and runs the same
 * extraction, validation and first-message code the app runs, then writes the profile next to them.
 *
 * A live Gmail read needs a token with `gmail.readonly`: pass `--token-env GMAIL_TOKEN` and the
 * mailbox is read through the API instead of a Takeout file.
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { GMAIL_FACTS_PROMPT, GMAIL_PROFILE_PROMPT } from "../packages/contracts/src/gmail-profile";
import { readMailbox, readProfile } from "../src/backend/gmail/gmail-read";
import { type MailboxMessage, buildMailboxDigest } from "../src/backend/gmail/mailbox-digest";
import { readMbox } from "../src/backend/gmail/mbox";
import { extractGmailProfile, type GmailMailboxSource } from "../src/backend/gmail/profile-service";

interface Args {
  mbox?: string;
  json?: string;
  tokenEnv?: string;
  owner?: string;
  prepare?: string;
  answers?: string;
  out?: string;
  name?: string;
}

function parseArgs(argv: readonly string[]): Args {
  const args: Args = {};
  for (let index = 0; index < argv.length; index++) {
    const flag = argv[index];
    const value = argv[index + 1];
    if (!flag?.startsWith("--")) continue;
    const key = flag.slice(2) as keyof Args;
    if (!value || value.startsWith("--")) continue;
    args[key] = value;
    index++;
  }
  return args;
}

async function mailboxOf(args: Args): Promise<GmailMailboxSource> {
  if (args.tokenEnv) {
    const accessToken = process.env[args.tokenEnv];
    if (!accessToken) throw new Error(`${args.tokenEnv} is not set`);
    const signedIn = await readProfile({ accessToken });
    const owner = args.owner ?? signedIn.emailAddress ?? "";
    let cached: MailboxMessage[] | null = null;
    return {
      owner: async () => owner,
      messages: async () => (cached ??= await readMailbox({ accessToken })),
    };
  }
  const source = args.mbox
    ? await readFile(args.mbox, "utf8")
    : args.json
      ? await readFile(args.json, "utf8")
      : null;
  if (source === null) throw new Error("Pass --mbox, --json or --token-env");
  const messages: MailboxMessage[] = args.mbox ? readMbox(source, args.owner ?? "") : JSON.parse(source);
  return {
    owner: async () => args.owner ?? "",
    messages: async () => messages,
  };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const source = await mailboxOf(args);
  const owner = await source.owner();
  const messages = await source.messages();
  const digest = buildMailboxDigest(messages, { owner });
  const out = args.out ?? args.prepare ?? args.answers ?? ".";

  if (args.prepare) {
    await mkdir(args.prepare, { recursive: true });
    await writeFile(join(args.prepare, "digest.txt"), digest.text, "utf8");
    await writeFile(
      join(args.prepare, "facts-prompt.txt"),
      `${GMAIL_FACTS_PROMPT}\n\n<mailbox_digest>\n${digest.text}\n</mailbox_digest>`,
      "utf8",
    );
    await writeFile(join(args.prepare, "profile-prompt.txt"), GMAIL_PROFILE_PROMPT, "utf8");
    console.log(
      `Prepared ${args.prepare}: ${messages.length} messages read, ${digest.messages.length} kept, digest ${digest.text.length} characters.`,
    );
    console.log(`Contacts: ${digest.contacts.slice(0, 5).map((contact) => contact.address).join(", ")}`);
    return;
  }

  const answers = args.answers ?? null;
  const result = await extractGmailProfile(source, {
    generate: async (prompt) => {
      if (!answers) throw new Error("Pass --answers <dir> with facts.txt and profile.txt, or --prepare");
      const file = prompt.includes("<mailbox_digest>") ? "facts.txt" : "profile.txt";
      return await readFile(join(answers, file), "utf8");
    },
  });

  await mkdir(out, { recursive: true });
  await writeFile(join(out, "profile.json"), JSON.stringify(result, null, 2), "utf8");
  if (result.profile?.firstMessage) await writeFile(join(out, "first-message.txt"), result.profile.firstMessage, "utf8");
  console.log(`Status: ${result.status} (${result.elapsedMs}ms, ${result.messages} messages read)`);
  if (result.profile) {
    console.log("\nProfile:");
    for (const line of result.profile.lines) console.log(`- ${line.text} [${line.facts.map((f) => `f${f}`).join(",")}]`);
    console.log("\nFirst message:\n");
    console.log(result.profile.firstMessage);
  }
  if (result.dropped.length) console.log(`\nDropped ${result.dropped.length} line(s):\n${result.dropped.join("\n")}`);
  if (result.error) console.log(`Error: ${result.error}`);
}

await main();
