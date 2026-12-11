export default function memoryReviewPlan(message: string) {
  const current = message.split("--- current message ---").at(-1) ?? message;
  const match = /<<CALLS([\s\S]*?)CALLS>>/u.exec(current);
  if (!match?.[1]) return null;
  const calls: { tool: string; arguments?: Record<string, string | number>; fails?: string }[] = JSON.parse(match[1]);
  return { calls, answer: "Done." };
}
