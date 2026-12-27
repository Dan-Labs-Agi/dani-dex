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
  const width = b.length + 1;
  const table = new Array<number>((a.length + 1) * width).fill(0);
  const length = (i: number, j: number): number => table[i * width + j] ?? 0;
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i * width + j] = a[i] === b[j] ? length(i + 1, j + 1) + 1 : Math.max(length(i + 1, j), length(i, j + 1));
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
    } else if (length(i + 1, j) >= length(i, j + 1)) i += 1;
    else j += 1;
  }
  return pairs;
}
