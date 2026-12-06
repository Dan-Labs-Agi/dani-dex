/** Saves each text once. Texts the agent already has are counted as saved. Returns the texts that failed. */
export async function saveEntriesOnce(
  existing: () => Promise<string[]>,
  create: (text: string) => Promise<void>,
  texts: string[],
): Promise<string[]> {
  const have = new Set(await existing());
  const failed: string[] = [];
  for (const text of texts) {
    if (have.has(text)) continue;
    try {
      await create(text);
      have.add(text);
    } catch {
      failed.push(text);
    }
  }
  return failed;
}
