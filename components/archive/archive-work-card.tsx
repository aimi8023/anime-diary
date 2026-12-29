"use client";

import type { CSSProperties } from "react";
import type { Anime } from "@/lib/types";
import { resolveAnimeFormat } from "@/lib/anime/format";
import { archiveMarkLabel, toDisplayMarks } from "@/lib/anime/marks";
import type { ArchiveWork } from "@/lib/archive/works";
import CoverImage from "@/components/cover-image";
import { getMarkTone, isGemRating } from "./visual-tone";

/** 卡片角落最多显示的标记数，其余折叠成 +N。 */
const MAX_VISIBLE_MARKS = 2;

interface ArchiveWorkCardProps {
  work: ArchiveWork;
  index: number;
  onSelect: (anime: Anime) => void;
  /** 仅首屏第一排卡片设为 true，其余走浏览器原生懒加载。 */
  eager?: boolean;
}

/**
 * 「按作品」视图的卡片：同一部作品的多季、上下半与剧场版合并为一张。
 * 海报取最新那条，评分取已评分条目的最高分，标记取并集。
 */
export default function ArchiveWorkCard({
  work,
  index,
  onSelect,
  eager = false,
}: ArchiveWorkCardProps) {
  // 以最新一条为代表：作品代表它最新的播出状态。
  const primary = work.records[work.records.length - 1];
  const marks = toDisplayMarks(
    work.records.flatMap((anime) => anime.marks ?? []),
  );
  const visibleMarks = marks.slice(0, MAX_VISIBLE_MARKS);
  const hiddenMarkCount = marks.length - visibleMarks.length;
  const gem = isGemRating(work.maxRating);
  const allMovies = work.records.every(
    (item) => resolveAnimeFormat(item.format) === "movie",
  );
  const seasonLine = work.isGrouped
    ? work.seasonLabels.join(" · ")
    : work.latestSeasonLabel;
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
        aria-label={`查看《${work.name}》详情`}
        className="ui-focus flex h-full w-full flex-col rounded-[1.1rem] p-1.5 text-left sm:p-2"
        onClick={() => onSelect(primary)}
        type="button"
      >
        {/* 与单作卡保持完全一致的 5:7 内嵌相框与顶边基准线，整排严丝合缝对齐 */}
        <div className="relative aspect-[5/7] w-full overflow-hidden rounded-[0.72rem] bg-gradient-to-br from-[#fdf1f6] to-[#eaf4fd] after:pointer-events-none after:absolute after:inset-0 after:rounded-[0.72rem] after:ring-1 after:ring-inset after:ring-[#1f1b33]/10">
          {primary.cover ? (
            <CoverImage
              alt=""
              className="object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.045]"
              fallbackLabel={work.name}
              loading={eager ? "eager" : "lazy"}
              sizes="(max-width: 419px) 50vw, (max-width: 639px) 33vw, (max-width: 1023px) 25vw, (max-width: 1279px) 16.67vw, 14.3vw"
              smartFit
              src={primary.cover}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-[#fdeef5] to-[#e8f2fc]">
              <span
                aria-hidden="true"
                className="text-3xl font-bold tracking-tight text-[var(--ink-subtle)]"
              >
                {work.name.charAt(0) || "◌"}
              </span>
              <span className="px-2 text-center text-[10px] font-semibold text-[var(--ink-subtle)]">
                封面暂缺
              </span>
            </div>
          )}

          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#1f1b33]/48 via-[#1f1b33]/12 to-transparent" />

          {(allMovies || work.isGrouped) && (
            <span className="absolute left-1.5 top-1.5 flex max-w-[66%] flex-wrap items-center gap-1">
              {allMovies && (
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
              {work.isGrouped && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#1f1b33]/78 px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
                  <svg
                    aria-hidden="true"
                    className="h-2.5 w-2.5 opacity-85"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2.2}
                    viewBox="0 0 24 24"
                  >
                    <rect height="14" rx="2" width="14" x="3" y="7" />
                    <path d="M7 7V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-2" />
                  </svg>
                  {work.records.length} 条目
                </span>
              )}
            </span>
          )}

          <span
            className={`absolute right-1.5 top-1.5 rounded-full px-2 py-0.5 text-[11px] font-extrabold tabular-nums shadow-sm ${
              gem
                ? "ui-rating-gem"
                : work.maxRating !== null
                  ? "border border-white/85 bg-[rgba(255,250,236,0.94)] text-[var(--warning)]"
                  : "border border-white/80 bg-[rgba(255,255,255,0.88)] text-[var(--ink-subtle)]"
            }`}
          >
            {work.maxRating !== null ? `★ ${work.maxRating}` : "未评分"}
          </span>

          {marks.length > 0 && (
            <span className="absolute bottom-1.5 left-1.5 right-1.5 flex flex-wrap gap-1">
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
        </div>

        <div className="flex flex-1 flex-col justify-between px-1 pb-1 pt-2">
          <h4
            className="line-clamp-2 min-h-10 text-[13.5px] font-bold leading-5 text-[var(--ink)] transition-colors duration-150 group-hover:text-[var(--accent-strong)]"
            title={work.name}
          >
            {work.name}
          </h4>
          <p
            className="mt-1 truncate text-[10.5px] font-medium leading-4 text-[var(--ink-subtle)]"
            title={seasonLine}
          >
            {seasonLine}
          </p>
        </div>
      </button>
    </article>
  );
}
