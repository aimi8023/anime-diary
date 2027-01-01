/**
 * 观看状态（极简两态）：已看完（watched）与正在追（watching）。
 *
 * 与 marks / format 一样只在这里维护单一来源，校验、备份、存储、
 * 公开展示和后台工作流全部读取此模块。旧记录缺省 status 时一律视为已看完。
 */
export const ARCHIVE_STATUSES = [
  { id: "watched", label: "已看完" },
  { id: "watching", label: "正在追" },
] as const;

export type AnimeStatus = (typeof ARCHIVE_STATUSES)[number]["id"];

const STATUS_LABELS = new Map<string, string>(
  ARCHIVE_STATUSES.map((item) => [item.id, item.label]),
);

export function isAnimeStatus(value: unknown): value is AnimeStatus {
  return typeof value === "string" && STATUS_LABELS.has(value);
}

/** 缺省或未知值按已看完兜底，存量记录免迁移可用。 */
export function resolveAnimeStatus(value: unknown): AnimeStatus {
  return value === "watching" ? "watching" : "watched";
}

export function isWatchingStatus(value: unknown): boolean {
  return resolveAnimeStatus(value) === "watching";
}

export function archiveStatusLabel(status: AnimeStatus | undefined): string {
  return STATUS_LABELS.get(resolveAnimeStatus(status)) ?? "已看完";
}
