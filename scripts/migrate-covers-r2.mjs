// 本地批量迁移脚本：把 data/anime.json 中的外链封面（如 lain.bgm.tv）下载并上传到自有 Cloudflare R2。
//
// 用法:
//   node scripts/migrate-covers-r2.mjs [--dry] [--limit N] [--concurrency N] [--proxy URL] [--verify]
//
// 参数说明：
//   --dry            只统计待迁移数量，不下载也不上传
//   --limit N        只迁移前 N 条（适合先试传 3 条验证自定义域名访问正常）
//   --concurrency N  并发数，默认 6
//   --proxy URL      覆盖下载/上传代理（默认读取 .env.local 的 BANGUMI_PROXY，传 "none" 表示直连）
//   --verify         上传完成后顺手抽查首条公网 URL 是否 HTTP 200 可访问
//
// 环境变量（从 .env.local 或系统环境变量读取）：
//   R2_ACCOUNT_ID          Cloudflare Account ID
//   R2_BUCKET              R2 桶名（如 anime-images-2026）
//   R2_PUBLIC_URL          公开域名（如 https://img.zhanghome.qzz.io）
//   R2_ACCESS_KEY_ID       R2 API Token 的 Access Key ID
//   R2_SECRET_ACCESS_KEY   R2 API Token 的 Secret Access Key
//
// 迁移完写回 data/anime.json 后，运行：
//   node scripts/sync-merge.mjs --fields cover,format
// 即可生成只同步封面（和类型）的安全导入包 scripts/import-to-prod.json。
import { createHash, createHmac } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ProxyAgent, fetch as undiciFetch } from "undici";

const DATA_FILE = path.join(process.cwd(), "data", "anime.json");
const CACHE_CONTROL = "public, max-age=31536000, immutable";
const MAX_COVER_BYTES = 10 * 1024 * 1024;
const EXT_BY_MIME = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

function loadDotEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!existsSync(envPath)) return {};
  const out = {};
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    out[key] = val;
  }
  return out;
}

const dotEnv = loadDotEnvLocal();
const envOf = (key) => (process.env[key] || dotEnv[key] || "").trim();

let dry = false;
let verify = false;
let limit = Infinity;
let concurrency = 6;
let proxyUrl = envOf("BANGUMI_PROXY") || envOf("HTTPS_PROXY") || "http://127.0.0.1:7897";

const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--dry") dry = true;
  if (args[i] === "--verify") verify = true;
  if (args[i] === "--limit") limit = Math.max(1, Number(args[++i]) || 1);
  if (args[i] === "--concurrency") concurrency = Math.max(1, Math.min(12, Number(args[++i]) || 6));
  if (args[i] === "--proxy") proxyUrl = args[++i] || "";
}

const accountId = envOf("R2_ACCOUNT_ID");
const bucket = envOf("R2_BUCKET");
const publicUrl = envOf("R2_PUBLIC_URL").replace(/\/+$/, "");
const accessKeyId = envOf("R2_ACCESS_KEY_ID");
const secretAccessKey = envOf("R2_SECRET_ACCESS_KEY");
const endpoint = (
  envOf("R2_ENDPOINT") ||
  (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "")
).replace(/\/+$/, "");

if (!dry && (!endpoint || !bucket || !publicUrl || !accessKeyId || !secretAccessKey)) {
  console.error(
    "缺少 R2 配置！请在 .env.local 中填写：\n" +
      "  R2_ACCOUNT_ID=...\n" +
      "  R2_BUCKET=anime-images-2026\n" +
      "  R2_PUBLIC_URL=https://img.zhanghome.qzz.io\n" +
      "  R2_ACCESS_KEY_ID=...\n" +
      "  R2_SECRET_ACCESS_KEY=...",
  );
  process.exit(1);
}

const dispatcher = proxyUrl && proxyUrl !== "none" ? new ProxyAgent(proxyUrl) : undefined;
const userAgent = envOf("BANGUMI_USER_AGENT") || "anime-diary/private";

const sha256Hex = (data) => createHash("sha256").update(data).digest("hex");
const hmac = (key, data) => createHmac("sha256", key).update(data).digest();
const encodeKey = (key) => key.split("/").map(encodeURIComponent).join("/");

function signR2({ method, key, payloadHash, contentType, cacheControl }) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const canonicalUri = `/${encodeURIComponent(bucket)}/${encodeKey(key)}`;
  const url = `${endpoint}${canonicalUri}`;
  const host = new URL(url).host;

  const pairs = [
    ["host", host],
    ["x-amz-content-sha256", payloadHash],
    ["x-amz-date", amzDate],
  ];
  if (contentType) pairs.push(["content-type", contentType]);
  if (cacheControl) pairs.push(["cache-control", cacheControl]);
  pairs.sort(([a], [b]) => a.localeCompare(b));

  const canonicalHeaders = pairs.map(([k, v]) => `${k}:${v}\n`).join("");
  const signedHeaders = pairs.map(([k]) => k).join(";");
  const canonicalRequest = [method, canonicalUri, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");

  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, "auto");
  const kService = hmac(kRegion, "s3");
  const kSigning = hmac(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign).digest("hex");

  const headers = {
    Authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (contentType) headers["Content-Type"] = contentType;
  if (cacheControl) headers["Cache-Control"] = cacheControl;
  return { url, headers };
}

async function fetchWithRetry(url, options, attempts = 3) {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await undiciFetch(url, {
        ...options,
        signal: AbortSignal.timeout(15000),
        ...(dispatcher ? { dispatcher } : {}),
      });
      if (res.status === 429 || res.status >= 500) {
        if (i < attempts - 1) {
          await new Promise((r) => setTimeout(r, 800 * (i + 1)));
          continue;
        }
      }
      return res;
    } catch (err) {
      if (i === attempts - 1) throw err;
      await new Promise((r) => setTimeout(r, 600 * (i + 1)));
    }
  }
  throw new Error("unreachable");
}

function detectImageType(url, mimeHeader) {
  const mime = String(mimeHeader || "").split(";")[0].trim().toLowerCase();
  if (EXT_BY_MIME[mime]) {
    return {
      contentType: mime === "image/jpg" ? "image/jpeg" : mime,
      ext: EXT_BY_MIME[mime],
    };
  }
  const m = url.match(/\.(jpe?g|png|webp|gif|avif)(?:$|\?)/i);
  if (m) {
    const ext = m[1].toLowerCase() === "jpeg" ? "jpg" : m[1].toLowerCase();
    return { contentType: ext === "jpg" ? "image/jpeg" : `image/${ext}`, ext };
  }
  return null;
}

async function headExists(key) {
  const signed = signR2({ method: "HEAD", key, payloadHash: sha256Hex("") });
  const res = await fetchWithRetry(signed.url, { method: "HEAD", headers: signed.headers });
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`R2 HEAD HTTP ${res.status}`);
  return true;
}

async function putObject(key, body, contentType) {
  const signed = signR2({
    method: "PUT",
    key,
    payloadHash: sha256Hex(body),
    contentType,
    cacheControl: CACHE_CONTROL,
  });
  const res = await fetchWithRetry(signed.url, {
    method: "PUT",
    headers: signed.headers,
    body: Buffer.from(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`R2 PUT HTTP ${res.status}${text ? `: ${text.slice(0, 120)}` : ""}`);
  }
}

const data = JSON.parse(readFileSync(DATA_FILE, "utf8"));
if (!Array.isArray(data)) {
  console.error("data/anime.json 不是数组");
  process.exit(1);
}

const ownPrefix = publicUrl ? `${publicUrl}/` : "";
const alreadyMigrated = data.filter((a) => ownPrefix && String(a.cover || "").startsWith(ownPrefix));
const pendingAll = data.filter((a) => {
  const c = String(a.cover || "").trim();
  if (!c) return false;
  if (ownPrefix && c.startsWith(ownPrefix)) return false;
  return /^https?:\/\//i.test(c);
});
const targets = pendingAll.slice(0, limit);

console.log(
  `总记录 ${data.length} 条 | 已在 R2: ${alreadyMigrated.length} 条 | 待迁移: ${pendingAll.length} 条 | 本次处理: ${targets.length} 条（并发=${concurrency}，代理=${dispatcher ? proxyUrl : "直连"}）`,
);

if (dry) {
  console.log("--dry 预演模式，未执行下载或上传。");
  if (dispatcher) await dispatcher.close();
  process.exit(0);
}

let uploaded = 0;
let reused = 0;
let totalBytes = 0;
let completed = 0;
const failed = [];
let firstMigratedUrl = "";
let cursor = 0;

async function worker() {
  while (cursor < targets.length) {
    const item = targets[cursor++];
    try {
      const dl = await fetchWithRetry(item.cover, {
        method: "GET",
        headers: {
          Accept: "image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8",
          "User-Agent": userAgent,
        },
      });
      if (!dl.ok) throw new Error(`下载封面失败 HTTP ${dl.status}`);
      const detected = detectImageType(item.cover, dl.headers.get("content-type"));
      if (!detected) throw new Error("响应不是受支持的图片类型");

      const bytes = new Uint8Array(await dl.arrayBuffer());
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_COVER_BYTES) {
        throw new Error(`图片大小异常: ${bytes.byteLength} bytes`);
      }

      const hash = sha256Hex(bytes);
      const key =
        Number.isInteger(item.bangumiId) && item.bangumiId > 0
          ? `covers/bgm-${item.bangumiId}-${hash.slice(0, 8)}.${detected.ext}`
          : `covers/ext-${hash.slice(0, 16)}.${detected.ext}`;

      const exists = await headExists(key);
      if (exists) {
        reused += 1;
      } else {
        await putObject(key, bytes, detected.contentType);
        uploaded += 1;
        totalBytes += bytes.byteLength;
      }

      const nextUrl = `${publicUrl}/${encodeKey(key)}`;
      item.cover = nextUrl;
      if (!firstMigratedUrl) firstMigratedUrl = nextUrl;
    } catch (err) {
      failed.push({ title: item.title, cover: item.cover, error: err instanceof Error ? err.message : String(err) });
    }
    completed += 1;
    if (completed % 20 === 0 || completed === targets.length) {
      process.stdout.write(`\r进度: ${completed}/${targets.length} (新上传 ${uploaded}, 复用 ${reused}, 失败 ${failed.length})`);
    }
  }
}

await Promise.all(Array.from({ length: concurrency }, () => worker()));
if (targets.length > 0) console.log();

console.log(
  `\n完成：新上传 ${uploaded} 张（${(totalBytes / 1024 / 1024).toFixed(2)} MB）| R2 已有复用 ${reused} 张 | 失败 ${failed.length} 张`,
);

if (failed.length > 0) {
  console.log("\n【失败明细】");
  for (const f of failed) {
    console.log(`  ✗ ${f.title}: ${f.error}`);
  }
}

if (uploaded + reused > 0) {
  writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), "utf8");
  console.log(`\n已更新本地镜像 ${DATA_FILE}`);
  console.log("下一步运行：node scripts/sync-merge.mjs --fields cover,format");
}

if (verify && firstMigratedUrl) {
  console.log(`\n抽查公开域名访问：${firstMigratedUrl}`);
  try {
    const check = await fetchWithRetry(firstMigratedUrl, { method: "HEAD" }, 2);
    console.log(`  HTTP ${check.status} | content-type=${check.headers.get("content-type")} | cache-control=${check.headers.get("cache-control")}`);
  } catch (err) {
    console.log(`  访问失败（可能自定义域名仍在初始化中）：${err instanceof Error ? err.message : String(err)}`);
  }
}

if (dispatcher) await dispatcher.close();
