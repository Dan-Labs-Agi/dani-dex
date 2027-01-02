export declare const channelOptions: Readonly<{ negotiated: true; id: 0 }>;

export declare function typedSession(options: {
  instruction?: string;
  voice?: boolean;
  send(event: object): void;
  ready(): void;
  close(error?: unknown): void;
  commands(...args: unknown[]): unknown;
  redirect(options?: { forgetPictures?: boolean }): void;
  linkChanged(connected: boolean): void;
  onStage?(stage: string): void;
  onLabel?(text: string, stamp?: number): unknown;
}): {
  answer(body: { session: { id: string }; transport: { type: "webrtc"; sdp: string } }): unknown;
  receive(data: string): Promise<void>;
  stop(): void;
};
