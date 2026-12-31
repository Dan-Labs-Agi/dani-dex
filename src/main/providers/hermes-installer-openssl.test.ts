import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { withOpenSslEnvironment } from "./hermes-installer";

const roots: string[] = [];

afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

describe("withOpenSslEnvironment", () => {
  it("points a source build at the Homebrew openssl that exists", async () => {
    const home = await mkdtemp(join(tmpdir(), "openssl-root-"));
    roots.push(home);
    const root = join(home, "openssl@3");
    await mkdir(join(root, "lib", "pkgconfig"), { recursive: true });

    const env = withOpenSslEnvironment({ PATH: "/usr/bin" }, [join(home, "missing"), root]);

    expect(env.OPENSSL_DIR).toBe(root);
    expect(env.PKG_CONFIG_PATH).toBe(join(root, "lib", "pkgconfig"));
    expect(env.PATH).toBe("/usr/bin");
  });

  it("keeps a pkg-config path the caller already set", async () => {
    const home = await mkdtemp(join(tmpdir(), "openssl-root-"));
    roots.push(home);
    const root = join(home, "openssl@3");
    await mkdir(root, { recursive: true });

    const env = withOpenSslEnvironment({ PKG_CONFIG_PATH: "/elsewhere" }, [root]);

    expect(env.PKG_CONFIG_PATH).toBe(`${join(root, "lib", "pkgconfig")}:/elsewhere`);
  });

  it("changes nothing when no Homebrew openssl is installed or one was chosen", () => {
    expect(withOpenSslEnvironment({ PATH: "/usr/bin" }, ["/nowhere/openssl@3"])).toEqual({ PATH: "/usr/bin" });
    expect(withOpenSslEnvironment({ OPENSSL_DIR: "/mine" }, ["/nowhere/openssl@3"])).toEqual({
      OPENSSL_DIR: "/mine",
    });
  });
});
