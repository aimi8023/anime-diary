"use client";

import type { Anime } from "@/lib/types";
import CoverImage from "@/components/cover-image";
import { resolveAnimeFormat } from "@/lib/anime/format";
import { isWatchingStatus } from "@/lib/anime/status";
import { formatSeasonLabel } from "@/lib/season-label";
import { archiveMarkLabel, toDisplayMarks } from "@/lib/anime/marks";
import { getMarkTone } from "@/components/archive/visual-tone";

interface AnimeListProps {
  animeList: Anime[];
  onEdit: (anime: Anime) => void;
  onDelete: (id: string) => void;
  deleting: string | null;
  onQuickRate?: (anime: Anime) => void;
}

export default function AnimeList({
  animeList,
  onEdit,
  onDelete,
  deleting,
  onQuickRate,
}: AnimeListProps) {
  if (animeList.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[rgba(91,83,112,0.2)] bg-white/38 px-5 py-12 text-center">
        <span
          aria-hidden="true"
          className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-strong)]"
        >
          ＋
        </span>
        <p className="mt-4 text-sm font-medium text-[var(--ink-muted)]">
          还没有添加任何番剧，点击添加记录开始吧
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {animeList.map((anime) => {
        const isWatching = isWatchingStatus(anime.status);
        return (
        <div
          key={anime.id}
          className="group flex items-center gap-3 rounded-2xl border border-white/75 bg-white/48 p-2.5 transition-colors hover:bg-white/72 sm:gap-4 sm:p-3"
        >
          <div className="relative h-20 w-14 flex-shrink-0 overflow-hidden rounded-xl border border-white/70 bg-white/40 shadow-sm">
            {anime.cover ? (
              <CoverImage
                alt={`${anime.title}封面`}
                className="object-cover"
                fallbackLabel={anime.title}
                sizes="56px"
                src={anime.cover}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-xs text-[var(--ink-subtle)]">
                无
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-[var(--ink)] sm:text-base">
              {anime.title}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--ink-muted)]">
              <span className="font-semibold text-[var(--accent-strong)]">
                {formatSeasonLabel(anime.season)}
              </span>
              {isWatching && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[rgba(46,121,173,0.34)] bg-[var(--info-soft)] px-2 py-0.5 font-bold text-[var(--info)]">
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-[var(--info)]"
                  />
                  正在追
                </span>
              )}
              {resolveAnimeFormat(anime.format) === "movie" && (
                <span className="rounded-full border border-[rgba(102,80,176,0.3)] bg-[var(--lilac-soft)] px-2 py-0.5 font-bold text-[var(--lilac)]">
                  剧场版
                </span>
              )}
              {anime.episodes > 0 && <span>{anime.episodes}话</span>}
              {anime.series && (
                <span
                  className="rounded-full border border-white/80 bg-white/60 px-2 py-1 font-bold text-[var(--info)]"
                  title={`与同作品集《${anime.series}》的条目合并展示`}
                >
                  作品集：{anime.series}
                </span>
              )}
              <span
                className={`rounded-full px-2 py-1 font-bold ${
                  anime.rating > 0
                    ? "bg-[var(--warning-soft)] text-[var(--warning)]"
                    : "bg-white/60 text-[var(--ink-subtle)]"
                }`}
              >
                {anime.rating > 0
                  ? `★ ${anime.rating}`
                  : isWatching
                    ? "暂未评分"
                    : "未评分"}
              </span>
              {toDisplayMarks(anime.marks).map((mark) => {
                const tone = getMarkTone(mark);
                return (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-bold ${tone.badge}`}
                    key={mark}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${tone.dot}`}
                    />
                    {archiveMarkLabel(mark)}
                  </span>
                );
              })}
            </div>
            {anime.comment.trim() ? (
              <p
                className="mt-1.5 truncate text-xs text-[var(--ink-muted)]"
                title={anime.comment}
              >
                “{anime.comment.trim()}”
              </p>
            ) : (
              <p className="mt-1.5 text-[11px] text-[var(--ink-subtle)]/80">
                暂无感想
              </p>
            )}
          </div>

          <div className="flex flex-shrink-0 items-center gap-1">
            {onQuickRate && (
              <button
                aria-label={
                  isWatching
                    ? `追完了《${anime.title}》`
                    : anime.rating === 0
                      ? `补评分《${anime.title}》`
                      : `打标记《${anime.title}》`
                }
                onClick={() => onQuickRate(anime)}
                className={`ui-button min-w-11 px-3 text-xs ${
                  isWatching
                    ? "border border-[rgba(46,121,173,0.34)] bg-[var(--info-soft)] text-[var(--info)] hover:bg-white"
                    : "ui-button-secondary"
                }`}
              >
                {isWatching
                  ? "追完了"
                  : anime.rating === 0
                    ? "补评分"
                    : "打标记"}
              </button>
            )}
            <button
              aria-label={`编辑《${anime.title}》`}
              onClick={() => onEdit(anime)}
              className="ui-button ui-button-secondary min-w-11 px-3 text-xs"
            >
              编辑
            </button>
            <button
              aria-label={`删除《${anime.title}》`}
              onClick={() => onDelete(anime.id)}
              disabled={deleting === anime.id}
              className="ui-button min-w-11 px-3 text-xs text-[var(--ink-subtle)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
            >
              {deleting === anime.id ? "..." : "删除"}
            </button>
          </div>
        </div>
        );
      })}
    </div>
  );
}
