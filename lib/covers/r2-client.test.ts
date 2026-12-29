import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isOwnR2CoverUrl, resolveR2Config } from "./r2-config";
import type { R2Config } from "./r2-config";
import {
  COVER_CACHE_CONTROL,
  headR2Object,
  putR2Object,
  resetR2DispatcherForTests,
  signR2Request,
} from "./r2-client";

const sampleConfig: R2Config = {
  accountId: "acc123",
  bucket: "anime-images-2026",
  endpoint: "https://acc123.r2.cloudflarestorage.com",
  publicUrl: "https://img.zhanghome.qzz.io",
  accessKeyId: "AKIAEXAMPLE",
  secretAccessKey: "secret-example-key",
};

describe("R2 config & SigV4 client", () => {
  beforeEach(() => {
    resetR2DispatcherForTests();
    vi.stubEnv("R2_PROXY", "");
    vi.stubEnv("HTTPS_PROXY", "");
    vi.stubEnv("https_proxy", "");
    vi.stubEnv("BANGUMI_PROXY", "");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    resetR2DispatcherForTests();
  });

  it("resolves config only when all required R2 env vars are valid", () => {
    expect(resolveR2Config({})).toBeNull();
    expect(
      resolveR2Config({
        R2_ACCOUNT_ID: "acc123",
        R2_BUCKET: "anime-images-2026",
        R2_PUBLIC_URL: "https://img.zhanghome.qzz.io/",
        R2_ACCESS_KEY_ID: "key",
        R2_SECRET_ACCESS_KEY: "secret",
      }),
    ).toEqual({
      accountId: "acc123",
      bucket: "anime-images-2026",
      endpoint: "https://acc123.r2.cloudflarestorage.com",
      publicUrl: "https://img.zhanghome.qzz.io",
      accessKeyId: "key",
      secretAccessKey: "secret",
    });
  });

  it("detects URLs already served by our own R2 public host", () => {
    expect(
      isOwnR2CoverUrl("https://img.zhanghome.qzz.io/covers/bgm-1.jpg", sampleConfig),
    ).toBe(true);
    expect(
      isOwnR2CoverUrl("https://lain.bgm.tv/pic/cover/l/1.jpg", sampleConfig),
    ).toBe(false);
  });

  it("produces valid AWS4-HMAC-SHA256 headers and URLs", () => {
    const signed = signR2Request({
      config: sampleConfig,
      method: "PUT",
      key: "covers/bgm-123-abcd1234.jpg",
      payloadHash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      contentType: "image/jpeg",
      cacheControl: COVER_CACHE_CONTROL,
      now: new Date("2026-12-29T00:00:00.000Z"),
    });

    expect(signed.url).toBe(
      "https://acc123.r2.cloudflarestorage.com/anime-images-2026/covers/bgm-123-abcd1234.jpg",
    );
    expect(signed.headers["x-amz-date"]).toBe("20261229T000000Z");
    expect(signed.headers["Content-Type"]).toBe("image/jpeg");
    expect(signed.headers["Cache-Control"]).toBe(COVER_CACHE_CONTROL);
    expect(signed.headers.Authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE\/20261229\/auto\/s3\/aws4_request, SignedHeaders=cache-control;content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/,
    );
  });

  it("uploads an object and returns its public custom-domain URL", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const url = await putR2Object(sampleConfig, {
      key: "covers/bgm-568244-12345678.jpg",
      body: new Uint8Array([0xff, 0xd8, 0xff]),
      contentType: "image/jpeg",
    });

    expect(url).toBe(
      "https://img.zhanghome.qzz.io/covers/bgm-568244-12345678.jpg",
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "https://acc123.r2.cloudflarestorage.com/anime-images-2026/covers/bgm-568244-12345678.jpg",
      expect.objectContaining({
        method: "PUT",
        headers: expect.objectContaining({
          "Content-Type": "image/jpeg",
          "Cache-Control": COVER_CACHE_CONTROL,
        }),
      }),
    );
  });

  it("checks object existence via HEAD", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(headR2Object(sampleConfig, "covers/a.jpg")).resolves.toBe(true);
    await expect(headR2Object(sampleConfig, "covers/b.jpg")).resolves.toBe(false);
  });
});
