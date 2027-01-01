"use client";

import type { CSSProperties } from "react";
import type { Anime } from "@/lib/types";
import { resolveAnimeFormat } from "@/lib/anime/format";
import { archiveMarkLabel, toDisplayMarks } from "@/lib/anime/marks";
import { isWatchingStatus } from "@/lib/anime/status";
import CoverImage from "@/components/cover-image";
import { getMarkTone, isGemRating } from "./visual-tone";

/** 卡片角落最多显示的标记数，其余折叠成 +N。 */
const MAX_VISIBLE_MARKS = 2;

interface ArchiveAnimeCardProps {
  anime: Anime;
  index: number;
  onSelect: (anime: Anime) => void;
  /** 评分维度分组时展示，补充卡片缺失的季度上下文。 */
  seasonLabel?: string;
  /** 仅首屏第一排卡片设为 true，其余走浏览器原生懒加载，避免 70 组首图抢跑。 */
  eager?: boolean;
}

export default function ArchiveAnimeCard({
  anime,
  index,
  onSelect,
  seasonLabel,
  eager = false,
}: ArchiveAnimeCardProps) {
  const marks = toDisplayMarks(anime.marks);
  const visibleMarks = marks.slice(0, MAX_VISIBLE_MARKS);
  const hiddenMarkCount = marks.length - visibleMarks.length;
  const gem = isGemRating(anime.rating);
  const isMovie = resolveAnimeFormat(anime.format) === "movie";
  const isWatching = isWatchingStatus(anime.status);
  const snippet = anime.comment?.trim();
  const enterStyle: CSSProperties | undefined =
    index < 8
      ? ({ "--card-delay": `${index * 24}ms` } as CSSProperties)
      : undefined;

  return (
    <article
      className={`ui-card ui-card-enter group relative overflow-hidden rounded-[1.1rem] hover:-translate-y-1.5 ${
        gem ? "ui-card-gem" : ""
      }`}
      style={enterStyle}
    >
      <button
        aria-label={`查看《${anime.title}》详情`}
        className="ui-focus flex h-full w-full flex-col rounded-[1.1rem] p-1.5 text-left sm:p-2"
        onClick={() => onSelect(anime)}
        type="button"
      >
        {/* 内嵌相框：5:7 贴合日漫标准海报比例 + 同心圆角 + 细内描边让白底/黑底封面都自然嵌合 */}
        <div className="relative aspect-[5/7] w-full overflow-hidden rounded-[0.72rem] bg-gradient-to-br from-[#fdf1f6] to-[#eaf4fd] after:pointer-events-none after:absolute after:inset-0 after:rounded-[0.72rem] after:ring-1 after:ring-inset after:ring-[#1f1b33]/10">
          {anime.cover ? (
            <CoverImage
              alt=""
              className="object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.045]"
              fallbackLabel={anime.title}
              loading={eager ? "eager" : "lazy"}
              sizes="(max-width: 419px) 50vw, (max-width: 639px) 33vw, (max-width: 1023px) 25vw, (max-width: 1279px) 16.67vw, 14.3vw"
              smartFit
              src={anime.cover}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-[#fdeef5] to-[#e8f2fc]">
              <span
                aria-hidden="true"
                className="text-3xl font-bold tracking-tight text-[var(--ink-subtle)]"
              >
                {anime.title.charAt(0) || "◌"}
              </span>
              <span className="px-2 text-center text-[10px] font-semibold text-[var(--ink-subtle)]">
                封面暂缺
              </span>
            </div>
          )}

          {/* 底部柔和暗部承托标记与感想摘录 */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#1f1b33]/48 via-[#1f1b33]/12 to-transparent transition-opacity duration-200 group-hover:opacity-95" />

          {(isMovie || seasonLabel) && (
            <span className="absolute left-1.5 top-1.5 flex max-w-[66%] flex-wrap items-center gap-1">
              {isMovie && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#c8bcff]/45 bg-[#29204d]/82 px-2 py-0.5 text-[10px] font-bold tracking-tight text-[#f4f0ff] shadow-sm">
                  <svg
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 opacity-90"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2.2}
                    viewBox="0 0 24 24"
                  >
                    <rect height="16" rx="2" width="18" x="3" y="4" />
                    <path d="M7 4v16M17 4v16M3 9h4M17 9h4M3 15h4M17 15h4" />
                  </svg>
                  剧场版
                </span>
              )}
              {seasonLabel && (
                <span className="rounded-full bg-[#1f1b33]/74 px-2 py-0.5 text-[10px] font-bold tracking-tight text-white shadow-sm">
                  {seasonLabel}
                </span>
              )}
            </span>
          )}

          <span
            className={`absolute right-1.5 top-1.5 rounded-full px-2 py-0.5 text-[11px] font-extrabold tabular-nums shadow-sm ${
              isWatching && anime.rating === 0
                ? "inline-flex items-center gap-1 border border-[rgba(46,121,173,0.38)] bg-[rgba(230,244,253,0.95)] text-[var(--info)]"
                : gem
                  ? "ui-rating-gem"
                  : anime.rating > 0
                    ? "border border-white/85 bg-[rgba(255,250,236,0.94)] text-[var(--warning)]"
                    : "border border-white/80 bg-[rgba(255,255,255,0.88)] text-[var(--ink-subtle)]"
            }`}
          >
            {isWatching && anime.rating === 0 ? (
              <>
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[var(--info)]"
                />
                追番中
              </>
            ) : anime.rating > 0 ? (
              `★ ${anime.rating}`
            ) : (
              "未评分"
            )}
          </span>

          {/* 标记移至海报左下角，避免与右上角评分挤占顶部角色构图 */}
          {marks.length > 0 && (
            <span
              className={`absolute bottom-1.5 left-1.5 right-1.5 flex flex-wrap gap-1 transition-opacity duration-200 ${
                snippet ? "sm:group-hover:opacity-0" : ""
              }`}
            >
              {visibleMarks.map((mark) => {
                const tone = getMarkTone(mark);
                return (
                  <span
                    className={`rounded-full border px-1.5 py-0.5 text-[10px] font-bold leading-none shadow-sm ${tone.posterBadge}`}
                    key={mark}
                  >
                    {archiveMarkLabel(mark)}
                  </span>
                );
              })}
              {hiddenMarkCount > 0 && (
                <span
                  aria-label={`另有 ${hiddenMarkCount} 个标记`}
                  className="rounded-full border border-white/85 bg-white/92 px-1.5 py-0.5 text-[10px] font-bold leading-none text-[var(--ink-muted)] shadow-sm"
                >
                  +{hiddenMarkCount}
                </span>
              )}
            </span>
          )}

          {/* 桌面端悬停时浮现简短感想摘录，增加私藏手账感 */}
          {snippet && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 hidden translate-y-1 bg-gradient-to-t from-[#1a152e]/88 via-[#1a152e]/62 to-transparent px-2.5 pb-2 pt-7 opacity-0 transition-all duration-200 sm:block sm:group-hover:translate-y-0 sm:group-hover:opacity-100"
            >
              <p className="line-clamp-2 text-[11px] font-medium leading-4 text-white/95">
                “{snippet}”
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-1 flex-col justify-between px-1 pb-1 pt-2">
          <h4
            className="line-clamp-2 min-h-10 text-[13.5px] font-bold leading-5 text-[var(--ink)] transition-colors duration-150 group-hover:text-[var(--accent-strong)]"
            title={anime.title}
          >
            {anime.title}
          </h4>
        </div>
      </button>
    </article>
  );
}
