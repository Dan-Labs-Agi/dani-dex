import { beforeEach, describe, expect, it, vi } from "vitest";

type Data = (chunk: string) => void;
const world = vi.hoisted(() => ({
  url: "",
  connect: (_socket: unknown) => {},
  closeBrowser: () => {},
  dismiss: vi.fn(async () => undefined),
  openURL: vi.fn(async () => undefined),
  serverClosed: vi.fn(),
  store: new Map<string, string>(),
  native: {
    startSignIn: vi.fn(async () => undefined),
    stopSignIn: vi.fn(async () => undefined),
    legacyChatSession: () => null,
  },
}));

vi.mock("expo/fetch", () => ({ fetch: vi.fn(async () => ({ status: 200 })) }));
vi.mock("./bounded-text", () => ({
  boundedText: async () => JSON.stringify({ access_token: "token", refresh_token: "again", expires_in: 60 }),
}));
vi.mock("expo-crypto", () => ({
  getRandomBytes: (size: number) => new Uint8Array(size).fill(7),
  digestStringAsync: async () => "digest",
  CryptoDigestAlgorithm: {},
  CryptoEncoding: {},
}));
vi.mock("expo-secure-store", () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  getItem: (key: string) => world.store.get(key) ?? null,
  setItem: (key: string, value: string) => void world.store.set(key, value),
}));
vi.mock("expo-web-browser", () => ({
  openBrowserAsync: (url: string) => {
    world.url = url;
    return new Promise<void>((resolve) => {
      world.closeBrowser = resolve;
    });
  },
  dismissBrowser: world.dismiss,
}));
vi.mock("react-native", () => ({
  AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) },
  Linking: { openURL: world.openURL },
}));
vi.mock("react-native-tcp-socket", () => ({
  default: {
    createServer: (connect: (socket: unknown) => void) => {
      world.connect = connect;
      return { on() {}, listen: (_options: unknown, ready: () => void) => ready(), close: world.serverClosed };
    },
  },
}));
vi.mock("@/shared/lib/platform", () => ({ isIOS: true }));
vi.mock("@/shared/lib/text", () => ({ currentText: () => ({ t: (key: string) => key }) }));
vi.mock("../model/native-module", () => ({ native: world.native }));

const { chatSignedIn, chatSignIn } = await import("./account");

beforeEach(() => {
  world.store.clear();
  world.url = "";
  world.dismiss.mockClear();
  world.serverClosed.mockClear();
});

describe("ChatGPT sign-in on iOS", () => {
  it("takes the redirect while the browser is open in the app, then closes the browser", async () => {
    const result = chatSignIn();
    await vi.waitFor(() => expect(world.url).toContain("https://auth.openai.com/oauth/authorize?"));
    expect(world.openURL).not.toHaveBeenCalled();
    const state = new URL(world.url).searchParams.get("state");
    let receive: Data = () => {};
    const write = vi.fn((_data: string, _encoding: string, done: () => void) => done());
    world.connect({
      setTimeout() {},
      on: (event: string, listener: Data) => {
        if (event === "data") receive = listener;
      },
      destroy() {},
      write,
    });
    receive(`GET /auth/callback?code=abc&state=${state} HTTP/1.1\r\n`);
    expect(await result).toBeNull();
    expect(write.mock.calls[0]?.[0]).toMatch(/^HTTP\/1\.1 200 OK\r\nCache-Control/);
    expect(world.dismiss).toHaveBeenCalledOnce();
    expect(world.native.stopSignIn).toHaveBeenCalled();
    expect(chatSignedIn()).toBe(true);
  });

  it("ends when the owner closes the browser", async () => {
    const result = chatSignIn();
    await vi.waitFor(() => expect(world.url).not.toBe(""));
    world.closeBrowser();
    expect(await result).toBe("mobile.settings.dash.signIn.incomplete");
    expect(world.serverClosed).toHaveBeenCalledOnce();
    expect(chatSignedIn()).toBe(false);
  });
});
