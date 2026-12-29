import { createHash } from "node:crypto";
import { ProxyAgent, fetch as undiciFetch } from "undici";
import { isOwnR2CoverUrl, resolveR2Config } from "./r2-config";
import type { R2Config } from "./r2-config";
import { putR2Object } from "./r2-client";

const DOWNLOAD_TIMEOUT_MS = 10_000;
const MAX_COVER_BYTES = 10 * 1024 * 1024;

const EXT_BY_CONTENT_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

const EXT_BY_PATH = /\.(jpe?g|png|webp|gif|avif)(?:$|\?)/i;

let downloadProxyDispatcher: ProxyAgent | null | undefined;

function getDownloadDispatcher(): ProxyAgent | undefined {
  if (downloadProxyDispatcher === undefined) {
    const proxyUrl =
      process.env.BANGUMI_PROXY ||
      process.env.HTTPS_PROXY ||
      process.env.https_proxy;
    downloadProxyDispatcher = proxyUrl ? new ProxyAgent(proxyUrl) : null;
  }
  return downloadProxyDispatcher ?? undefined;
}

export function resetMirrorDispatcherForTests(): void {
  downloadProxyDispatcher = undefined;
}

/** 拦截私网/环回地址，防止管理员误填或恶意构造内网探测 URL（SSRF）。 */
export function isSafeRemoteCoverUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return false;
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "[::1]" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return false;
  }

  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return false;
    }
  }

  return true;
}

function detectImageType(
  url: string,
  contentTypeHeader: string | null,
): { contentType: string; ext: string } | null {
  const mime = (contentTypeHeader ?? "").split(";")[0].trim().toLowerCase();
  if (EXT_BY_CONTENT_TYPE[mime]) {
    return {
      contentType: mime === "image/jpg" ? "image/jpeg" : mime,
      ext: EXT_BY_CONTENT_TYPE[mime],
    };
  }

  const match = url.match(EXT_BY_PATH);
  if (match) {
    const rawExt = match[1].toLowerCase();
    const ext = rawExt === "jpeg" ? "jpg" : rawExt;
    const contentType = ext === "jpg" ? "image/jpeg" : `image/${ext}`;
    return { contentType, ext };
  }

  return null;
}

export function buildCoverObjectKey(params: {
  body: Uint8Array;
  ext: string;
  bangumiId?: number;
}): string {
  const hash = createHash("sha256").update(params.body).digest("hex");
  if (params.bangumiId && Number.isInteger(params.bangumiId) && params.bangumiId > 0) {
    return `covers/bgm-${params.bangumiId}-${hash.slice(0, 8)}.${params.ext}`;
  }
  return `covers/ext-${hash.slice(0, 16)}.${params.ext}`;
}

async function downloadCoverBytes(
  url: string,
): Promise<{ body: Uint8Array; contentType: string; ext: string }> {
  const headers: Record<string, string> = {
    Accept: "image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8",
    "User-Agent": process.env.BANGUMI_USER_AGENT || "anime-diary/private",
  };
  const dispatcher = getDownloadDispatcher();

  const response = dispatcher
    ? ((await undiciFetch(url, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
        dispatcher,
      })) as unknown as Response)
    : await fetch(url, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      });

  if (!response.ok) {
    throw new Error(`下载外部封面失败（HTTP ${response.status}）`);
  }

  const detected = detectImageType(url, response.headers.get("content-type"));
  if (!detected) {
    throw new Error("外部封面不是受支持的图片格式");
  }

  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_COVER_BYTES) {
    throw new Error("外部封面超过 10 MB 上限");
  }

  const buffer = new Uint8Array(await response.arrayBuffer());
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_COVER_BYTES) {
    throw new Error("外部封面文件大小无效");
  }

  return {
    body: buffer,
    contentType: detected.contentType,
    ext: detected.ext,
  };
}

export interface MirrorCoverOptions {
  bangumiId?: number;
  config?: R2Config | null;
  logger?: Pick<Console, "warn">;
}

/**
 * 将外部封面自动镜像转存至自有 Cloudflare R2。
 * - 未配置 R2 或封面已在自有 R2 下时原样返回；
 * - 遇到临时网络波动时记录安全告警并回退保留原 URL，不阻断管理员保存。
 */
export async function mirrorCoverToR2(
  coverUrl: string,
  options: MirrorCoverOptions = {},
): Promise<string> {
  const trimmed = coverUrl.trim();
  if (!trimmed) return "";

  const config =
    options.config !== undefined ? options.config : resolveR2Config();
  if (!config) return trimmed;
  if (isOwnR2CoverUrl(trimmed, config)) return trimmed;
  if (!isSafeRemoteCoverUrl(trimmed)) return trimmed;

  try {
    const downloaded = await downloadCoverBytes(trimmed);
    const key = buildCoverObjectKey({
      body: downloaded.body,
      ext: downloaded.ext,
      bangumiId: options.bangumiId,
    });
    return await putR2Object(config, {
      key,
      body: downloaded.body,
      contentType: downloaded.contentType,
    });
  } catch (error) {
    const logger = options.logger ?? console;
    logger.warn(
      "Cover mirror to R2 failed, falling back to original URL:",
      error instanceof Error ? error.message : "unknown error",
    );
    return trimmed;
  }
}
