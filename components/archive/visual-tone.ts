/**
 * 公开档案的视觉语义映射：标记色板、殿堂高分判定、季节色标与锚点 id。
 * 只服务展示层，不改变 lib/anime/marks.ts 的词表与校验契约。
 */

export function isGemRating(rating: number | null | undefined): boolean {
  return typeof rating === "number" && Number.isFinite(rating) && rating >= 9.5;
}

export interface MarkVisualTone {
  dot: string;
  chipActive: string;
  chipHover: string;
  badge: string;
  posterBadge: string;
}

const MARK_TONES: Record<string, MarkVisualTone> = {
  rewatch: {
    dot: "bg-[var(--accent)]",
    chipActive:
      "border-[rgba(219,79,135,0.42)] bg-[var(--accent-soft)] text-[var(--accent-strong)] shadow-[0_2px_10px_rgba(219,79,135,0.12)]",
    chipHover: "hover:border-[rgba(219,79,135,0.34)] hover:text-[var(--accent-strong)]",
    badge:
      "border-[rgba(219,79,135,0.32)] bg-[var(--accent-soft)] text-[var(--accent-strong)]",
    posterBadge:
      "border-white/85 bg-[rgba(255,244,249,0.94)] text-[var(--accent-strong)]",
  },
  source: {
    dot: "bg-[var(--info)]",
    chipActive:
      "border-[rgba(46,121,173,0.4)] bg-[var(--info-soft)] text-[var(--info)] shadow-[0_2px_10px_rgba(46,121,173,0.12)]",
    chipHover: "hover:border-[rgba(46,121,173,0.34)] hover:text-[var(--info)]",
    badge:
      "border-[rgba(46,121,173,0.3)] bg-[var(--info-soft)] text-[var(--info)]",
    posterBadge:
      "border-white/85 bg-[rgba(238,248,255,0.94)] text-[var(--info)]",
  },
  sequel: {
    dot: "bg-[var(--lilac)]",
    chipActive:
      "border-[rgba(102,80,176,0.4)] bg-[var(--lilac-soft)] text-[var(--lilac)] shadow-[0_2px_10px_rgba(102,80,176,0.12)]",
    chipHover: "hover:border-[rgba(102,80,176,0.34)] hover:text-[var(--lilac)]",
    badge:
      "border-[rgba(102,80,176,0.3)] bg-[var(--lilac-soft)] text-[var(--lilac)]",
    posterBadge:
      "border-white/85 bg-[rgba(244,241,255,0.94)] text-[var(--lilac)]",
  },
};

const FALLBACK_MARK_TONE: MarkVisualTone = {
  dot: "bg-[var(--ink-subtle)]",
  chipActive:
    "border-[rgba(91,83,112,0.3)] bg-white text-[var(--ink)] shadow-sm",
  chipHover: "hover:border-[rgba(91,83,112,0.28)] hover:text-[var(--ink)]",
  badge: "border-[rgba(91,83,112,0.2)] bg-white/85 text-[var(--ink-muted)]",
  posterBadge: "border-white/85 bg-white/92 text-[var(--ink-muted)]",
};

export function getMarkTone(markId: string): MarkVisualTone {
  return MARK_TONES[markId] ?? FALLBACK_MARK_TONE;
}

/** 分组头色点：按实际播出月份（1月冰紫 / 4月樱粉 / 7月晴蓝 / 10月秋珀）或评分档位着色。 */
export function groupAccentColor(
  groupKey: string,
  groupMode: "season" | "rating",
): string {
  if (groupMode === "rating") {
    const score = Number(groupKey.replace(/^★/, ""));
    if (Number.isFinite(score) && score >= 9.5) return "#d4982e";
    if (Number.isFinite(score) && score > 0) return "var(--warning)";
    return "var(--ink-subtle)";
  }
  if (groupKey.endsWith("春")) return "var(--season-jan)";
  if (groupKey.endsWith("夏")) return "var(--season-apr)";
  if (groupKey.endsWith("秋")) return "var(--season-jul)";
  if (groupKey.endsWith("冬")) return "var(--season-oct)";
  return "var(--ink-subtle)";
}

/** 为分组 section 生成稳定的 DOM 锚点 id，供右侧快速索引平滑定位。 */
export function archiveGroupDomId(groupKey: string): string {
  return `archive-group-${encodeURIComponent(groupKey)}`;
}
