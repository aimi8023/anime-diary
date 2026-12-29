import { createHash, createHmac } from "node:crypto";
import { ProxyAgent, fetch as undiciFetch } from "undici";
import type { R2Config } from "./r2-config";

const R2_REGION = "auto";
const R2_SERVICE = "s3";
const REQUEST_TIMEOUT_MS = 15_000;
export const COVER_CACHE_CONTROL = "public, max-age=31536000, immutable";

let r2ProxyDispatcher: ProxyAgent | null | undefined;

function getR2Dispatcher(): ProxyAgent | undefined {
  if (r2ProxyDispatcher === undefined) {
    const proxyUrl =
      process.env.R2_PROXY ||
      process.env.HTTPS_PROXY ||
      process.env.https_proxy ||
      process.env.BANGUMI_PROXY;
    r2ProxyDispatcher = proxyUrl ? new ProxyAgent(proxyUrl) : null;
  }
  return r2ProxyDispatcher ?? undefined;
}

export function resetR2DispatcherForTests(): void {
  r2ProxyDispatcher = undefined;
}

function sha256Hex(data: Uint8Array | string): string {
  return createHash("sha256").update(data).digest("hex");
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

function encodeObjectKey(key: string): string {
  return key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

function formatAmzDate(date: Date): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

export interface SignedR2Request {
  url: string;
  headers: Record<string, string>;
}

/**
 * 使用标准 AWS Signature Version 4 签名 R2 S3 API 请求。
 * 零重型 SDK 依赖，直接跑在 Node / Vercel Serverless 与本地脚本中。
 */
export function signR2Request(params: {
  config: R2Config;
  method: "PUT" | "HEAD";
  key: string;
  payloadHash: string;
  contentType?: string;
  cacheControl?: string;
  now?: Date;
}): SignedR2Request {
  const { config, method, key, payloadHash, contentType, cacheControl } = params;
  const now = params.now ?? new Date();
  const { amzDate, dateStamp } = formatAmzDate(now);

  const canonicalUri = `/${encodeURIComponent(config.bucket)}/${encodeObjectKey(key)}`;
  const url = `${config.endpoint}${canonicalUri}`;
  const host = new URL(url).host;

  const headerPairs: Array<[string, string]> = [
    ["host", host],
    ["x-amz-content-sha256", payloadHash],
    ["x-amz-date", amzDate],
  ];
  if (contentType) headerPairs.push(["content-type", contentType]);
  if (cacheControl) headerPairs.push(["cache-control", cacheControl]);

  headerPairs.sort(([a], [b]) => a.localeCompare(b));

  const canonicalHeaders = headerPairs
    .map(([name, value]) => `${name}:${value.trim()}\n`)
    .join("");
  const signedHeaders = headerPairs.map(([name]) => name).join(";");

  const canonicalRequest = [
    method,
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${R2_REGION}/${R2_SERVICE}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmacSha256(`AWS4${config.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, R2_REGION);
  const kService = hmacSha256(kRegion, R2_SERVICE);
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning)
    .update(stringToSign)
    .digest("hex");

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const headers: Record<string, string> = {
    Authorization: authorization,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (contentType) headers["Content-Type"] = contentType;
  if (cacheControl) headers["Cache-Control"] = cacheControl;

  return { url, headers };
}

async function sendRequest(
  url: string,
  init: RequestInit,
): Promise<Response> {
  const dispatcher = getR2Dispatcher();
  if (dispatcher) {
    return (await undiciFetch(url, {
      ...(init as object),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      dispatcher,
    })) as unknown as Response;
  }
  return fetch(url, {
    ...init,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

/** 检查 R2 桶中指定对象是否已存在。 */
export async function headR2Object(
  config: R2Config,
  key: string,
): Promise<boolean> {
  const signed = signR2Request({
    config,
    method: "HEAD",
    key,
    payloadHash: sha256Hex(""),
  });
  const response = await sendRequest(signed.url, {
    method: "HEAD",
    headers: signed.headers,
  });
  if (response.status === 404) return false;
  if (!response.ok) {
    throw new Error(`R2 HEAD 失败（HTTP ${response.status}）`);
  }
  return true;
}

/** 上传封面图片到 R2，写入永久不可变缓存头并返回公开访问 URL。 */
export async function putR2Object(
  config: R2Config,
  input: {
    key: string;
    body: Uint8Array;
    contentType: string;
    cacheControl?: string;
  },
): Promise<string> {
  const cacheControl = input.cacheControl ?? COVER_CACHE_CONTROL;
  const signed = signR2Request({
    config,
    method: "PUT",
    key: input.key,
    payloadHash: sha256Hex(input.body),
    contentType: input.contentType,
    cacheControl,
  });

  const response = await sendRequest(signed.url, {
    method: "PUT",
    headers: signed.headers,
    body: Buffer.from(input.body),
  });

  if (!response.ok) {
    throw new Error(`R2 PUT 失败（HTTP ${response.status}）`);
  }

  return `${config.publicUrl}/${encodeObjectKey(input.key)}`;
}
