"use client";

import { useEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { createPortal } from "react-dom";
import { motion, useReducedMotion } from "framer-motion";
import type { Anime } from "@/lib/types";
import CoverImage from "@/components/cover-image";
import {
  archiveFormatLabel,
  resolveAnimeFormat,
  type AnimeFormat,
} from "@/lib/anime/format";
import {
  archiveMarkHint,
  archiveMarkLabel,
  toDisplayMarks,
} from "@/lib/anime/marks";
import { isWatchingStatus } from "@/lib/anime/status";
import { formatSeasonLabel } from "@/lib/season-label";
import { useFocusTrap } from "@/components/use-focus-trap";
import { getMarkTone, isGemRating } from "./visual-tone";

function seasonOrder(season: string): number {
  const match = season.match(/^(\d{4})(春|夏|秋|冬)$/);
  if (!match) return 0;
  const order = { 春: 1, 夏: 4, 秋: 7, 冬: 10 }[match[2]] ?? 0;
  return Number(match[1]) * 100 + order;
}

interface AnimeDetailDialogProps {
  anime: Anime | null;
  /** 同作品（同一 series）的其他条目；作品视图点开时一并展示。 */
  siblings?: Anime[];
  onClose: () => void;
  /** 在当前筛选结果中移动相对步长；不提供时隐藏切换控件。 */
  onNavigate?: (delta: 1 | -1) => void;
  /** 当前记录在结果序列中的位置，用于边界判断与计数展示。 */
  position?: { index: number; total: number } | null;
  /** 单条记录分享路径（如 /?anime=id）；提供时显示复制链接按钮。 */
  sharePath?: string | null;
  /** 切换到同作品的其他条目。 */
  onSelectSibling?: (anime: Anime) => void;
  /** 点击档期时反向筛选同档期番剧；不提供时档期保持静态展示。 */
  onFilterSeason?: (season: string) => void;
  /** 点击标记时反向筛选带该标记的作品；不提供时标记保持静态展示。 */
  onFilterMark?: (mark: string) => void;
  /** 点击类型徽标时反向筛选番剧或剧场版；不提供时保持静态展示。 */
  onFilterFormat?: (format: AnimeFormat) => void;
}

export default function AnimeDetailDialog({
  anime,
  siblings = [],
  onClose,
  onNavigate,
  position,
  sharePath,
  onSelectSibling,
  onFilterSeason,
  onFilterMark,
  onFilterFormat,
}: AnimeDetailDialogProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const mobileScrollRef = useRef<HTMLDivElement>(null);
  const paneScrollRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const shouldReduceMotion = useReducedMotion();
  const [copied, setCopied] = useState(false);

  // 用 ref 读取最新回调，让开关生命周期只依赖“是否打开”，
  // 切换相邻记录时不会重新锁定滚动或打断焦点。
  const onCloseRef = useRef(onClose);
  const onNavigateRef = useRef(onNavigate);
  useEffect(() => {
    onCloseRef.current = onClose;
    onNavigateRef.current = onNavigate;
  });

  const isOpen = Boolean(anime);
  useFocusTrap(panelRef, isOpen);
  const canNavigate = Boolean(onNavigate && position && position.total > 1);
  const navIndex = canNavigate && position ? position.index : 0;
  const navTotal = canNavigate && position ? position.total : 0;
  const hasPrev = canNavigate && navIndex > 0;
  const hasNext = canNavigate && navIndex < navTotal - 1;

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onCloseRef.current();
      if (!onNavigateRef.current) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        setCopied(false);
        onNavigateRef.current(-1);
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        setCopied(false);
        onNavigateRef.current(1);
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocusRef.current?.focus();
    };
  }, [isOpen]);

  // 切换到相邻记录时，把两个滚动容器都回到顶部，避免停留在上一部的位置。
  useEffect(() => {
    if (mobileScrollRef.current) mobileScrollRef.current.scrollTop = 0;
    if (paneScrollRef.current) paneScrollRef.current.scrollTop = 0;
  }, [anime?.id]);

  async function copyShareLink() {
    if (!sharePath) return;
    const url = `${window.location.origin}${sharePath}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        // 剪贴板 API 不可用时的兜底（http 环境或旧浏览器）。
        const textarea = document.createElement("textarea");
        textarea.value = url;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        textarea.remove();
      }
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  if (!anime) return null;
  if (typeof document === "undefined") return null;
  const tags = Array.isArray(anime.tags) ? anime.tags : [];
  // 标记按作品并集展示：同作品里任意一条打过的标记，在这部的详情里都成立。
  // 正常情况下保存已同步到各条目，这里求并集是为了兼容归集前的老数据。
  const marks = toDisplayMarks([
    ...(anime.marks ?? []),
    ...siblings.flatMap((entry) => entry.marks ?? []),
  ]);
  const gem = isGemRating(anime.rating);
  const format = resolveAnimeFormat(anime.format);
  const formatLabel = archiveFormatLabel(format);
  const isWatching = isWatchingStatus(anime.status);
  // 同作品条目固定按播出时间线排列，切换不同季时卡片位置保持稳定。
  const seriesEntries =
    siblings.length > 0
      ? [anime, ...siblings].sort(
          (a, b) =>
            seasonOrder(a.season) - seasonOrder(b.season) ||
            a.title.localeCompare(b.title, "zh-CN"),
        )
      : [];

  function closeFromBackdrop(event: MouseEvent<HTMLDivElement>) {
    if (event.target === event.currentTarget) onClose();
  }

  return createPortal(
    <div
      aria-labelledby="anime-detail-title"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#1c1730]/58 backdrop-blur-md md:items-center md:p-6"
      onClick={closeFromBackdrop}
      role="dialog"
    >
      <motion.article
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="relative max-h-[94vh] w-full overflow-hidden rounded-t-[2rem] border border-white/85 bg-[var(--canvas)] shadow-[var(--shadow-lg)] md:max-w-[960px] md:rounded-[2rem]"
        initial={{
          opacity: 0,
          scale: shouldReduceMotion ? 1 : 0.985,
          y: shouldReduceMotion ? 0 : 18,
        }}
        ref={panelRef}
        transition={{ duration: shouldReduceMotion ? 0 : 0.24, ease: "easeOut" }}
      >
        <div className="absolute right-4 top-4 z-20 flex items-center gap-1.5">
          {canNavigate && (
            <>
              <span
                aria-hidden="true"
                className="mr-1 hidden rounded-full border border-white/85 bg-white/92 px-2.5 py-1 text-[11px] font-bold tabular-nums text-[var(--ink-muted)] shadow-sm backdrop-blur sm:block"
              >
                {navIndex + 1} / {navTotal}
              </span>
              <button
                aria-label="上一部"
                className="ui-icon-button border border-white/85 bg-white/92 shadow-sm backdrop-blur"
                disabled={!hasPrev}
                onClick={() => {
                  setCopied(false);
                  onNavigate?.(-1);
                }}
                type="button"
              >
                <svg
                  aria-hidden="true"
                  className="h-4 w-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  viewBox="0 0 24 24"
                >
                  <path d="M15 19l-7-7 7-7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <button
                aria-label="下一部"
                className="ui-icon-button border border-white/85 bg-white/92 shadow-sm backdrop-blur"
                disabled={!hasNext}
                onClick={() => {
                  setCopied(false);
                  onNavigate?.(1);
                }}
                type="button"
              >
                <svg
                  aria-hidden="true"
                  className="h-4 w-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  viewBox="0 0 24 24"
                >
                  <path d="M9 5l7 7-7 7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </>
          )}
          <button
            aria-label="关闭详情"
            className="ui-icon-button border border-white/85 bg-white/92 text-xl font-normal text-[var(--ink-muted)] shadow-sm backdrop-blur"
            onClick={onClose}
            ref={closeButtonRef}
            type="button"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>

        <div
          className="grid max-h-[94vh] overflow-y-auto md:grid-cols-[minmax(260px,0.78fr)_minmax(0,1.35fr)] md:overflow-hidden"
          ref={mobileScrollRef}
        >
          <section
            aria-label="作品封面"
            className="relative flex min-h-[230px] flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#efe6f6] to-[#ddeaf6] px-8 py-6 md:min-h-[580px] md:p-8"
          >
            {anime.cover && (
              <>
                <CoverImage
                  alt=""
                  className="scale-115 object-cover opacity-40 blur-2xl"
                  fallbackMode="hidden"
                  sizes="360px"
                  src={anime.cover}
                />
                <div className="absolute inset-0 bg-gradient-to-b from-white/10 via-[var(--canvas)]/10 to-[#1f1b33]/32" />
              </>
            )}
            <div
              className={`relative aspect-[2/3] w-[42vw] max-w-[180px] overflow-hidden rounded-[1.25rem] border bg-white/45 shadow-[0_26px_72px_rgba(31,27,51,0.32)] md:w-full md:max-w-[276px] md:rounded-[1.45rem] ${
                gem ? "border-[#f3d189]/90 ring-2 ring-[#f3d189]/35" : "border-white/75"
              }`}
            >
              {anime.cover ? (
                <CoverImage
                  alt={`${anime.title}封面`}
                  className="object-cover"
                  fallbackLabel={anime.title}
                  priority
                  sizes="280px"
                  src={anime.cover}
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-3 text-[var(--ink-subtle)]">
                  <span
                    aria-hidden="true"
                    className="text-5xl font-bold tracking-tight"
                  >
                    {anime.title.charAt(0) || "◌"}
                  </span>
                  <span className="text-sm font-semibold">封面暂缺</span>
                </div>
              )}
            </div>
            <p
              aria-hidden="true"
              className="relative mt-4 hidden rounded-full border border-white/55 bg-white/55 px-3 py-1 text-[11px] font-bold tracking-wider text-[var(--ink)] shadow-sm md:block"
            >
              {formatSeasonLabel(anime.season)}
            </p>
          </section>

          <section
            aria-label="追番详情"
            className="relative md:max-h-[94vh] md:overflow-y-auto"
            ref={paneScrollRef}
          >
            <div className="space-y-6 px-6 pb-8 pt-6 sm:px-8 md:px-10 md:pb-10 md:pt-14">
              <header aria-live="polite">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="ui-kicker">
                    {formatSeasonLabel(anime.season)} · MY ARCHIVE
                  </p>
                  {onFilterFormat ? (
                    <button
                      aria-label={`筛选类型「${formatLabel}」`}
                      className={`ui-focus inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition hover:-translate-y-0.5 ${
                        format === "movie"
                          ? "border-[rgba(102,80,176,0.34)] bg-[var(--lilac-soft)] text-[var(--lilac)]"
                          : "border-[rgba(46,121,173,0.28)] bg-[var(--info-soft)] text-[var(--info)]"
                      }`}
                      onClick={() => onFilterFormat(format)}
                      title={`点击筛选全部${formatLabel}`}
                      type="button"
                    >
                      {formatLabel}
                    </button>
                  ) : (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                        format === "movie"
                          ? "border-[rgba(102,80,176,0.34)] bg-[var(--lilac-soft)] text-[var(--lilac)]"
                          : "border-[rgba(46,121,173,0.28)] bg-[var(--info-soft)] text-[var(--info)]"
                      }`}
                    >
                      {formatLabel}
                    </span>
                  )}
                  {isWatching && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[rgba(46,121,173,0.34)] bg-[var(--info-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--info)]">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full bg-[var(--info)]"
                      />
                      正在追
                    </span>
                  )}
                </div>
                <h2
                  className="mt-2.5 text-2xl font-extrabold tracking-[-0.025em] text-[var(--ink)] sm:text-3xl"
                  id="anime-detail-title"
                >
                  {anime.title}
                </h2>
                {anime.originalTitle && (
                  <p className="mt-1.5 text-xs font-medium text-[var(--ink-subtle)] sm:text-sm">
                    {anime.originalTitle}
                  </p>
                )}
              </header>

              <dl className="grid grid-cols-2 gap-2.5 text-sm sm:grid-cols-4">
                <div
                  className={`rounded-2xl border p-3 ${
                    isWatching && anime.rating === 0
                      ? "border-[rgba(46,121,173,0.28)] bg-[var(--info-soft)]"
                      : gem
                        ? "ui-rating-gem"
                        : anime.rating > 0
                          ? "border-amber-200/70 bg-[var(--warning-soft)]"
                          : "border-white/85 bg-white/76"
                  }`}
                >
                  <dt
                    className={`text-[11px] font-semibold ${
                      isWatching && anime.rating === 0
                        ? "text-[var(--info)]/85"
                        : gem
                          ? "text-[var(--gold-ink)]/80"
                          : anime.rating > 0
                            ? "text-[var(--warning)]/85"
                            : "text-[var(--ink-subtle)]"
                    }`}
                  >
                    评分
                  </dt>
                  <dd
                    className={`mt-1 text-base font-extrabold tabular-nums ${
                      isWatching && anime.rating === 0
                        ? "text-[var(--info)]"
                        : gem
                          ? "text-[var(--gold-ink)]"
                          : anime.rating > 0
                            ? "text-[var(--warning)]"
                            : "text-[var(--ink-muted)]"
                    }`}
                  >
                    {anime.rating > 0
                      ? `★ ${anime.rating}`
                      : isWatching
                        ? "追番中"
                        : "未评分"}
                  </dd>
                </div>
                {onFilterSeason && /^\d{4}[春夏秋冬]$/.test(anime.season) ? (
                  <button
                    aria-label={`筛选${formatSeasonLabel(anime.season)}档期`}
                    className="ui-focus group rounded-2xl border border-white/85 bg-white/76 p-3 text-left transition hover:-translate-y-0.5 hover:border-[rgba(219,79,135,0.36)] hover:bg-white"
                    onClick={() => onFilterSeason(anime.season)}
                    title={`点击查看 ${formatSeasonLabel(anime.season)} 全部作品`}
                    type="button"
                  >
                    <dt className="flex items-center justify-between text-[11px] font-semibold text-[var(--ink-subtle)]">
                      <span>档期</span>
                      <span
                        aria-hidden="true"
                        className="text-[10px] text-[var(--accent-strong)] opacity-60 transition group-hover:opacity-100"
                      >
                        筛选 ↗
                      </span>
                    </dt>
                    <dd className="mt-1 font-bold text-[var(--ink)] transition-colors group-hover:text-[var(--accent-strong)]">
                      {formatSeasonLabel(anime.season)}
                    </dd>
                  </button>
                ) : (
                  <div className="rounded-2xl border border-white/85 bg-white/76 p-3">
                    <dt className="text-[11px] font-semibold text-[var(--ink-subtle)]">
                      档期
                    </dt>
                    <dd className="mt-1 font-bold text-[var(--ink)]">
                      {formatSeasonLabel(anime.season)}
                    </dd>
                  </div>
                )}
                {anime.episodes > 0 && (
                  <div className="rounded-2xl border border-white/85 bg-white/76 p-3">
                    <dt className="text-[11px] font-semibold text-[var(--ink-subtle)]">
                      集数
                    </dt>
                    <dd className="mt-1 font-bold tabular-nums text-[var(--ink)]">
                      {anime.episodes} 话
                    </dd>
                  </div>
                )}
                {anime.airDate && (
                  <div className="rounded-2xl border border-white/85 bg-white/76 p-3">
                    <dt className="text-[11px] font-semibold text-[var(--ink-subtle)]">
                      首播
                    </dt>
                    <dd className="mt-1 font-bold tabular-nums text-[var(--ink)]">
                      {anime.airDate}
                    </dd>
                  </div>
                )}
              </dl>

              {anime.comment && (
                <section className="relative overflow-hidden rounded-[1.35rem] border border-white/88 bg-white/78 p-5 shadow-[0_6px_22px_rgba(48,37,74,0.05),inset_0_1px_0_rgba(255,255,255,0.95)]">
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-4 left-0 w-1 rounded-r-full bg-gradient-to-b from-[var(--accent)] via-[#8b5cc4] to-[var(--info)]"
                  />
                  <span
                    aria-hidden="true"
                    className="ui-serif-accent pointer-events-none absolute right-4 top-1 select-none text-5xl leading-none text-[var(--accent)]/12"
                  >
                    ”
                  </span>
                  <h3 className="ui-kicker pl-1">我的感想</h3>
                  <p className="mt-2.5 whitespace-pre-wrap pl-1 text-[14.5px] leading-7 text-[var(--ink)]/88">
                    {anime.comment}
                  </p>
                </section>
              )}

              {(marks.length > 0 || tags.length > 0) && (
                <div className="space-y-2.5">
                  {marks.length > 0 && (
                    <div
                      aria-label="标记"
                      className="flex flex-wrap items-center gap-2"
                    >
                      <span className="text-xs font-bold text-[var(--ink-subtle)]">
                        标记
                      </span>
                      {marks.map((mark) => {
                        const tone = getMarkTone(mark);
                        const label = archiveMarkLabel(mark);
                        const hint = archiveMarkHint(mark);
                        if (onFilterMark) {
                          return (
                            <button
                              aria-label={`筛选标记「${label}」`}
                              className={`ui-focus inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition hover:-translate-y-0.5 hover:shadow-sm ${tone.badge}`}
                              key={mark}
                              onClick={() => onFilterMark(mark)}
                              title={
                                hint
                                  ? `${hint}（点击筛选同类作品）`
                                  : `点击筛选「${label}」作品`
                              }
                              type="button"
                            >
                              <span
                                aria-hidden="true"
                                className={`h-1.5 w-1.5 rounded-full ${tone.dot}`}
                              />
                              {label}
                            </button>
                          );
                        }
                        return (
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${tone.badge}`}
                            key={mark}
                            title={hint}
                          >
                            <span
                              aria-hidden="true"
                              className={`h-1.5 w-1.5 rounded-full ${tone.dot}`}
                            />
                            {label}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {tags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {tags.map((tag) => (
                        <span
                          className="inline-flex min-h-7 items-center rounded-full border border-[rgba(91,83,112,0.14)] bg-white/74 px-2.5 text-xs font-medium text-[var(--ink-muted)]"
                          key={tag}
                        >
                          <span
                            aria-hidden="true"
                            className="mr-0.5 text-[var(--ink-subtle)]"
                          >
                            #
                          </span>
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* 作品视图点开一部作品时，把同作品的所有条目按播出时间线列出。 */}
              {seriesEntries.length > 0 && (
                <div>
                  <p className="mb-2.5 text-xs font-bold text-[var(--ink-subtle)]">
                    同作品 · 共 {seriesEntries.length} 个条目
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {seriesEntries.map((entry) => {
                      const isCurrent = entry.id === anime.id;
                      return (
                        <button
                          aria-current={isCurrent ? "true" : undefined}
                          className={`w-[92px] shrink-0 rounded-xl border p-1 text-left transition ${
                            isCurrent
                              ? "border-[rgba(219,79,135,0.48)] bg-[var(--accent-soft)]/85 shadow-sm"
                              : "border-white/85 bg-white/70 hover:-translate-y-0.5 hover:bg-white"
                          }`}
                          disabled={isCurrent || !onSelectSibling}
                          key={entry.id}
                          onClick={() => onSelectSibling?.(entry)}
                          type="button"
                        >
                          <span className="relative block aspect-[2/3] overflow-hidden rounded-lg">
                            {entry.cover ? (
                              <CoverImage
                                alt=""
                                className="object-cover"
                                fallbackLabel={entry.title}
                                sizes="92px"
                                src={entry.cover}
                              />
                            ) : (
                              <span className="flex h-full items-center justify-center bg-gradient-to-br from-[#fdeef5] to-[#e8f2fc] text-lg font-bold text-[var(--ink-subtle)]">
                                {entry.title.charAt(0) || "◌"}
                              </span>
                            )}
                            <span className="absolute right-1 top-1 rounded-full bg-white/92 px-1 py-0.5 text-[9px] font-extrabold text-[var(--warning)] shadow-sm">
                              {entry.rating > 0 ? `★${entry.rating}` : "—"}
                            </span>
                            {resolveAnimeFormat(entry.format) === "movie" && (
                              <span className="absolute bottom-1 left-1 rounded-full bg-[#29204d]/84 px-1.5 py-0.5 text-[8px] font-bold text-[#f4f0ff]">
                                剧场版
                              </span>
                            )}
                          </span>
                          <span
                            className={`mt-1 block truncate text-[10px] font-bold leading-3.5 ${
                              isCurrent
                                ? "text-[var(--accent-strong)]"
                                : "text-[var(--ink-muted)]"
                            }`}
                          >
                            {formatSeasonLabel(entry.season)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {(anime.bangumiUrl || sharePath) && (
                <div className="flex flex-wrap gap-3 pt-1">
                  {anime.bangumiUrl && (
                    <a
                      className="ui-button ui-button-primary"
                      href={anime.bangumiUrl}
                      rel="noreferrer"
                      target="_blank"
                    >
                      在 Bangumi 查看
                    </a>
                  )}
                  {sharePath && (
                    <button
                      className="ui-button ui-button-secondary"
                      onClick={() => {
                        void copyShareLink();
                      }}
                      type="button"
                    >
                      {copied ? "链接已复制 ✓" : "复制分享链接"}
                    </button>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      </motion.article>
    </div>,
    document.body,
  );
}
