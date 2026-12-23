import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => request.headers }));

import { siteOrigin } from "./site-origin";

beforeEach(() => {
  request.headers = new Headers({ host: "evil.example" });
  for (const name of [
    "SITE_URL",
    "VERCEL_ENV",
    "VERCEL_URL",
    "VERCEL_PROJECT_PRODUCTION_URL",
  ]) {
    vi.stubEnv(name, "");
  }
  vi.stubEnv("NODE_ENV", "production");
});

afterEach(() => vi.unstubAllEnvs());

describe("siteOrigin", () => {
  it("should prefer SITE_URL and drop any path", async () => {
    vi.stubEnv("SITE_URL", "https://show.example/some/path");
    vi.stubEnv("VERCEL_URL", "preview.vercel.app");
    await expect(siteOrigin()).resolves.toBe("https://show.example");
  });

  it("should use the production domain on Vercel production", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_URL", "mail-show-abc123.vercel.app");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "mail-show.vercel.app");
    await expect(siteOrigin()).resolves.toBe("https://mail-show.vercel.app");
  });

  it("should use the deployment's own host on a Vercel preview", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_URL", "mail-show-abc123.vercel.app");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "mail-show.vercel.app");
    await expect(siteOrigin()).resolves.toBe("https://mail-show-abc123.vercel.app");
  });

  it("should throw in production rather than trust the Host header", async () => {
    await expect(siteOrigin()).rejects.toThrow(/SITE_URL/);
  });

  it("should use the Host header in development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    request.headers = new Headers({ host: "localhost:3007" });
    await expect(siteOrigin()).resolves.toBe("http://localhost:3007");
  });

  it("should default to localhost:3000 in development without a Host header", async () => {
    vi.stubEnv("NODE_ENV", "development");
    request.headers = new Headers();
    await expect(siteOrigin()).resolves.toBe("http://localhost:3000");
  });
});
