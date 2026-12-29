/**
 * 动画播出形式（极简两类）：番剧（TV / WEB / OVA 等）与剧场版（动画电影）。
 *
 * 与 `marks` 一样只在这里维护单一来源，校验、筛选、Bangumi 映射、
 * 后台表单与公开展示都从这里读取。旧记录缺省 `format` 时视为 `"tv"`。
 */
export const ARCHIVE_FORMATS = [
  { id: "tv", label: "番剧" },
  { id: "movie", label: "剧场版" },
] as const;

export type AnimeFormat = (typeof ARCHIVE_FORMATS)[number]["id"];

const FORMAT_LABELS = new Map<string, string>(
  ARCHIVE_FORMATS.map((item) => [item.id, item.label]),
);

export function isAnimeFormat(value: unknown): value is AnimeFormat {
  return typeof value === "string" && FORMAT_LABELS.has(value);
}

/** 缺省或未知值统一按常规番剧处理，保证老数据免迁移可用。 */
export function resolveAnimeFormat(value: unknown): AnimeFormat {
  return value === "movie" ? "movie" : "tv";
}

export function archiveFormatLabel(format: AnimeFormat | undefined): string {
  return FORMAT_LABELS.get(resolveAnimeFormat(format)) ?? "番剧";
}

/** Bangumi 条目的 `platform` 字段映射到本站两类形式。 */
export function formatFromBangumiPlatform(
  platform: unknown,
): AnimeFormat {
  return typeof platform === "string" && platform.trim() === "剧场版"
    ? "movie"
    : "tv";
}
