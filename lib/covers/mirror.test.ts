import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { R2Config } from "./r2-config";
import { resetR2DispatcherForTests } from "./r2-client";
import {
  isSafeRemoteCoverUrl,
  mirrorCoverToR2,
  resetMirrorDispatcherForTests,
} from "./mirror";

const r2Config: R2Config = {
  accountId: "acc123",
  bucket: "anime-images-2026",
  endpoint: "https://acc123.r2.cloudflarestorage.com",
  publicUrl: "https://img.zhanghome.qzz.io",
  accessKeyId: "AKIAEXAMPLE",
  secretAccessKey: "secret-example-key",
};

describe("mirrorCoverToR2", () => {
  beforeEach(() => {
    resetMirrorDispatcherForTests();
    resetR2DispatcherForTests();
    vi.stubEnv("BANGUMI_PROXY", "");
    vi.stubEnv("HTTPS_PROXY", "");
    vi.stubEnv("https_proxy", "");
    vi.stubEnv("R2_PROXY", "");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    resetMirrorDispatcherForTests();
    resetR2DispatcherForTests();
  });

  it("blocks localhost and private IP ranges against SSRF", () => {
    expect(isSafeRemoteCoverUrl("http://127.0.0.1/a.jpg")).toBe(false);
    expect(isSafeRemoteCoverUrl("http://localhost:3000/a.jpg")).toBe(false);
    expect(isSafeRemoteCoverUrl("http://192.168.1.1/a.jpg")).toBe(false);
    expect(isSafeRemoteCoverUrl("http://169.254.169.254/latest")).toBe(false);
    expect(isSafeRemoteCoverUrl("https://lain.bgm.tv/pic/cover/l/1.jpg")).toBe(
      true,
    );
  });

  it("returns original URL untouched when R2 is not configured or URL is already on R2", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      mirrorCoverToR2("https://lain.bgm.tv/pic/cover/l/1.jpg", { config: null }),
    ).resolves.toBe("https://lain.bgm.tv/pic/cover/l/1.jpg");

    await expect(
      mirrorCoverToR2("https://img.zhanghome.qzz.io/covers/bgm-1-abcd1234.jpg", {
        config: r2Config,
      }),
    ).resolves.toBe("https://img.zhanghome.qzz.io/covers/bgm-1-abcd1234.jpg");

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("downloads an external cover and uploads it to R2 with a content-hashed key", async () => {
    const imageBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(imageBytes, {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const mirrored = await mirrorCoverToR2(
      "https://lain.bgm.tv/pic/cover/l/55/e2/568244_e64dA.jpg",
      { bangumiId: 568244, config: r2Config },
    );

    expect(mirrored).toMatch(
      /^https:\/\/img\.zhanghome\.qzz\.io\/covers\/bgm-568244-[0-9a-f]{8}\.jpg$/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: "PUT" });
  });

  it("falls back safely to the original URL when download or upload fails", async () => {
    const warn = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("error", { status: 502 })),
    );

    const url = "https://lain.bgm.tv/pic/cover/l/broken.jpg";
    await expect(
      mirrorCoverToR2(url, { config: r2Config, logger: { warn } }),
    ).resolves.toBe(url);
    expect(warn).toHaveBeenCalledOnce();
  });
});
