// 本地辅助脚本：按 bangumiId 从 Bangumi 拉取 platform，为存量记录自动补全 format（tv / movie）。
//
// 用法:
//   node scripts/backfill-format.mjs [--dry] [--force] [--proxy URL] [--concurrency N]
//
// 参数说明：
//   --dry            只拉取并打印识别清单，不修改 data/anime.json
//   --force          重拉已有 format 的记录（默认跳过已填 format 的条目）
//   --proxy URL      覆盖代理地址（默认读取 .env.local / 环境变量中的 BANGUMI_PROXY，否则 http://127.0.0.1:7897；传 "none" 表示直连）
//   --concurrency N  并发请求数，默认 4（避免触发 Bangumi 限流）
//
// 写回 data/anime.json 后，再执行：
//   node scripts/sync-merge.mjs --fields format
// 即可在 /admin 备份恢复中无损导入云端（仅同步 format 字段，不动评分/感想/标记）。
import { ProxyAgent, fetch as undiciFetch } from "undici";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const API_BASE = "https://api.bgm.tv";
const DATA_FILE = path.join(process.cwd(), "data", "anime.json");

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
const envOf = (key) => process.env[key] || dotEnv[key] || "";

let proxyUrl = envOf("BANGUMI_PROXY") || envOf("HTTPS_PROXY") || "http://127.0.0.1:7897";
let dry = false;
let force = false;
let concurrency = 4;

const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--dry") dry = true;
  if (args[i] === "--force") force = true;
  if (args[i] === "--proxy") proxyUrl = args[++i] || "";
  if (args[i] === "--concurrency") {
    concurrency = Math.max(1, Math.min(8, Number(args[++i]) || 4));
  }
}

const dispatcher =
  proxyUrl && proxyUrl !== "none" ? new ProxyAgent(proxyUrl) : undefined;
const headers = {
  Accept: "application/json",
  "User-Agent": envOf("BANGUMI_USER_AGENT") || "anime-diary/private",
};
if (envOf("BANGUMI_ACCESS_TOKEN")) {
  headers.Authorization = `Bearer ${envOf("BANGUMI_ACCESS_TOKEN")}`;
}

const data = JSON.parse(readFileSync(DATA_FILE, "utf8"));
if (!Array.isArray(data)) {
  console.error("data/anime.json 不是数组");
  process.exit(1);
}

const targets = data.filter(
  (item) =>
    Number.isInteger(item.bangumiId) &&
    item.bangumiId > 0 &&
    (force || !item.format),
);

console.log(
  `总记录 ${data.length} 条，本次需查询 Bangumi ${targets.length} 条（并发=${concurrency}，代理=${dispatcher ? proxyUrl : "直连"}）`,
);

async function fetchPlatform(bangumiId) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await undiciFetch(`${API_BASE}/v0/subjects/${bangumiId}`, {
        headers,
        signal: AbortSignal.timeout(10000),
        ...(dispatcher ? { dispatcher } : {}),
      });
      if (response.status === 429) {
        await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
        continue;
      }
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const subject = await response.json();
      return typeof subject.platform === "string" ? subject.platform.trim() : "";
    } catch (err) {
      if (attempt === 2) throw err;
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
    }
  }
  return "";
}

const movies = [];
const failed = [];
let completed = 0;
let cursor = 0;

async function worker() {
  while (cursor < targets.length) {
    const item = targets[cursor++];
    try {
      const platform = await fetchPlatform(item.bangumiId);
      const format = platform === "剧场版" ? "movie" : "tv";
      item.format = format;
      if (format === "movie") {
        movies.push({ title: item.title, season: item.season, bangumiId: item.bangumiId });
      }
    } catch (err) {
      failed.push({ title: item.title, bangumiId: item.bangumiId, error: String(err) });
    }
    completed += 1;
    if (completed % 40 === 0 || completed === targets.length) {
      process.stdout.write(`\r进度: ${completed}/${targets.length}`);
    }
  }
}

await Promise.all(Array.from({ length: concurrency }, () => worker()));
if (targets.length > 0) console.log();

console.log(
  `\n识别完成：剧场版 ${movies.length} 部 | 番剧 ${targets.length - movies.length - failed.length} 部 | 失败 ${failed.length} 部`,
);

if (movies.length > 0) {
  console.log("\n【识别出的剧场版】");
  for (const movie of movies) {
    console.log(`  🎬 [${movie.season}] ${movie.title} (bgm:${movie.bangumiId})`);
  }
}

if (failed.length > 0) {
  console.log("\n【查询失败条目】");
  for (const f of failed) {
    console.log(`  ✗ ${f.title} (bgm:${f.bangumiId}): ${f.error}`);
  }
}

if (!dry && targets.length > failed.length) {
  writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), "utf8");
  console.log(`\n已写回 ${DATA_FILE}`);
  console.log("同步到云端请运行：node scripts/sync-merge.mjs --fields format");
} else if (dry) {
  console.log("\n--dry 预演模式，未修改 data/anime.json");
}

if (dispatcher) await dispatcher.close();
