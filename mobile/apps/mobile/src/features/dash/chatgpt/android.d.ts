export declare function openDash(
  app: string,
  call: (name: string, request: { method: string; params: Record<string, unknown> }) => Promise<unknown>,
  signal: undefined,
  task: { sessionId: string },
  onFailure: (error: unknown) => void,
): Promise<{
  next(options: { video: boolean }): Promise<unknown>;
  receive: (...args: unknown[]) => unknown;
  redirect(options?: { forgetPictures?: boolean }): void;
  announce(text: string, stamp?: number): unknown;
  stop(): Promise<unknown>;
}>;
