export interface R2Config {
  accountId: string;
  bucket: string;
  endpoint: string;
  publicUrl: string;
  accessKeyId: string;
  secretAccessKey: string;
}

function cleanEnv(value: string | undefined): string {
  return (value ?? "").trim().replace(/^["']|["']$/g, "");
}

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

/**
 * 读取 Cloudflare R2 图床配置。
 * 未配置完整时返回 null，系统自动降级为保留原始封面 URL，不影响本地开发与测试。
 */
export function resolveR2Config(
  env: Record<string, string | undefined> = process.env,
): R2Config | null {
  const accountId = cleanEnv(env.R2_ACCOUNT_ID);
  const bucket = cleanEnv(env.R2_BUCKET);
  const publicUrlRaw = cleanEnv(env.R2_PUBLIC_URL);
  const accessKeyId = cleanEnv(env.R2_ACCESS_KEY_ID);
  const secretAccessKey = cleanEnv(env.R2_SECRET_ACCESS_KEY);
  const explicitEndpoint = cleanEnv(env.R2_ENDPOINT);

  const endpoint = explicitEndpoint
    ? stripTrailingSlash(explicitEndpoint)
    : accountId
      ? `https://${accountId}.r2.cloudflarestorage.com`
      : "";

  if (!endpoint || !bucket || !publicUrlRaw || !accessKeyId || !secretAccessKey) {
    return null;
  }

  let normalizedPublicUrl: string;
  try {
    const parsed = new URL(publicUrlRaw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    normalizedPublicUrl = stripTrailingSlash(parsed.toString());
  } catch {
    return null;
  }

  return {
    accountId,
    bucket,
    endpoint,
    publicUrl: normalizedPublicUrl,
    accessKeyId,
    secretAccessKey,
  };
}

/** 判断封面 URL 是否已经位于本站自有 R2 公开域名下。 */
export function isOwnR2CoverUrl(url: string, config: R2Config): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  return (
    trimmed === config.publicUrl ||
    trimmed.startsWith(`${config.publicUrl}/`)
  );
}
