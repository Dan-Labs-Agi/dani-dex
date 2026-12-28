export default function memoryReviewPlan(message: string) {
  const current = message.split("--- current message ---").at(-1) ?? message;
  const command = /<<RUN([\s\S]*?)RUN>>/u.exec(current)?.[1];
  if (command) return { commands: [command], answer: "Done." };
  const match = /<<CALLS([\s\S]*?)CALLS>>/u.exec(current);
  if (!match?.[1]) return null;
  const calls: { tool: string; arguments?: Record<string, string | number>; fails?: string }[] = JSON.parse(match[1]);
  return { calls, answer: "Done." };
}
