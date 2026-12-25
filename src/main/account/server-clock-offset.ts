const HTTP_DATE_RESOLUTION_MS = 1_000;

export function serverClockOffsetMs(dateHeader: string | null, requestedAt: number, receivedAt: number): number {
  const serverSecondStart = dateHeader ? Date.parse(dateHeader) : Number.NaN;
  if (!Number.isFinite(serverSecondStart)) return 0;
  if (serverSecondStart > receivedAt) return serverSecondStart - receivedAt;
  const serverSecondEnd = serverSecondStart + HTTP_DATE_RESOLUTION_MS;
  if (serverSecondEnd < requestedAt) return serverSecondEnd - requestedAt;
  return 0;
}
