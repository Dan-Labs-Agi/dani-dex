/** A small line diff for a rewrite: enough to read why the text changed. */
export function unifiedDiff(before: string, after: string, beforeLabel = "current", afterLabel = "proposed"): string {
  const a = before.split("\n");
  const b = after.split("\n");
  const lines: string[] = [`--- ${beforeLabel}`, `+++ ${afterLabel}`];
  const lcs = longestCommonSubsequence(a, b);
  let i = 0;
  let j = 0;
  for (const [ai, bi] of [...lcs, [a.length, b.length] as const]) {
    while (i < ai) lines.push(`-${a[i++] ?? ""}`);
    while (j < bi) lines.push(`+${b[j++] ?? ""}`);
    if (ai < a.length && bi < b.length) {
      lines.push(` ${a[ai] ?? ""}`);
      i = ai + 1;
      j = bi + 1;
    }
  }
  return lines.join("\n");
}

function longestCommonSubsequence(a: readonly string[], b: readonly string[]): [number, number][] {
  const table: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i]![j] = a[i] === b[j] ? (table[i + 1]![j + 1] ?? 0) + 1 : Math.max(table[i + 1]![j] ?? 0, table[i]![j + 1] ?? 0);
    }
  }
  const pairs: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      pairs.push([i, j]);
      i += 1;
      j += 1;
    } else if ((table[i + 1]![j] ?? 0) >= (table[i]![j + 1] ?? 0)) i += 1;
    else j += 1;
  }
  return pairs;
}
