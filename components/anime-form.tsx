"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import type { AnimeInput } from "@/lib/types";
import {
  ARCHIVE_FORMATS,
  resolveAnimeFormat,
  type AnimeFormat,
} from "@/lib/anime/format";
import { ARCHIVE_MARKS } from "@/lib/anime/marks";
import {
  ARCHIVE_STATUSES,
  resolveAnimeStatus,
  type AnimeStatus,
} from "@/lib/anime/status";
import { suggestSeries } from "@/lib/anime/series-match";
import InlineFeedback from "@/components/feedback/inline-feedback";

const SEASONS = [
  { value: "春", label: "1月" },
  { value: "夏", label: "4月" },
  { value: "秋", label: "7月" },
  { value: "冬", label: "10月" },
];

// 校验层要求季度为四位年份（如 2026春），这里保持同一来源。
const CURRENT_YEAR = new Date().getFullYear();

function seasonValue(year: number, season: string): string {
  return `${String(year).padStart(4, "0")}${season}`;
}

interface AnimeFormProps {
  initial?: Partial<AnimeInput> | null;
  suggestedTags?: string[];
  /** 已存在的作品集名，用于输入框的候选下拉。 */
  knownSeries?: string[];
  submitLabel?: string;
  onSave: (data: AnimeInput) => Promise<void>;
  onCancel: () => void;
  /** 字段相对初始值发生变化时上报，供外层做离开确认。 */
  onDirtyChange?: (dirty: boolean) => void;
}

export default function AnimeForm({
  initial,
  suggestedTags = [],
  knownSeries = [],
  submitLabel,
  onSave,
  onCancel,
  onDirtyChange,
}: AnimeFormProps) {
  const [title, setTitle] = useState(initial?.title || "");
  const [year, setYear] = useState(
    initial?.season && /^\d{4}/.test(initial.season)
      ? parseInt(initial.season.substring(0, 4), 10)
      : CURRENT_YEAR,
  );
  const [season, setSeason] = useState(initial?.season ? initial.season.substring(4, 5) : SEASONS[0].value);
  const [cover, setCover] = useState(initial?.cover || "");
  const [rating, setRating] = useState(initial?.rating ?? 5);
  const [comment, setComment] = useState(initial?.comment || "");
  const [episodes, setEpisodes] = useState(initial?.episodes ?? 0);
  const [tags, setTags] = useState<string[]>(initial?.tags ?? []);
  const [marks, setMarks] = useState<string[]>(initial?.marks ?? []);
  const [format, setFormat] = useState<AnimeFormat>(() =>
    resolveAnimeFormat(initial?.format),
  );
  const [watchStatus, setWatchStatus] = useState<AnimeStatus>(() =>
    resolveAnimeStatus(initial?.status),
  );
  const [series, setSeries] = useState(initial?.series ?? "");
  // 猜中的候选被用户忽略后就不再提示，避免每次改动标题都弹回来。
  const [dismissedSuggestions, setDismissedSuggestions] = useState<string[]>([]);
  const [showSeriesPicker, setShowSeriesPicker] = useState(false);
  const [seriesQuery, setSeriesQuery] = useState("");
  const knownSeriesOptions = useMemo(
    () => [...new Set(knownSeries.map((name) => name.trim()).filter(Boolean))],
    [knownSeries],
  );

  // 大多数新增记录本身就是一部完整作品，所以默认「独立作品」什么都不用填。
  // 只有标题看起来像已有作品时才提示一键归集。
  const seriesSuggestions = useMemo(
    () =>
      suggestSeries(
        title,
        knownSeriesOptions.map((name) => ({ name, memberCount: 1 })),
      ).filter((match) => !dismissedSuggestions.includes(match.series)),
    [title, knownSeriesOptions, dismissedSuggestions],
  );
  const [tagInput, setTagInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // 相对初始值是否有改动，供外层在切换工作区前做确认。
  const isDirty =
    title !== (initial?.title || "") ||
    seasonValue(year, season) !==
      (initial?.season ?? seasonValue(CURRENT_YEAR, SEASONS[0].value)) ||
    cover !== (initial?.cover || "") ||
    rating !== (initial?.rating ?? 5) ||
    comment !== (initial?.comment || "") ||
    episodes !== (initial?.episodes ?? 0) ||
    JSON.stringify(tags) !== JSON.stringify(initial?.tags ?? []) ||
    JSON.stringify(marks) !== JSON.stringify(initial?.marks ?? []) ||
    format !== resolveAnimeFormat(initial?.format) ||
    watchStatus !== resolveAnimeStatus(initial?.status) ||
    series.trim() !== (initial?.series ?? "");

  const dirtyReportedRef = useRef(false);
  useEffect(() => {
    if (dirtyReportedRef.current === isDirty) return;
    dirtyReportedRef.current = isDirty;
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!title.trim()) {
      setError("请输入番剧标题");
      return;
    }

    setSaving(true);
    try {
      await onSave({
        title: title.trim(),
        season: seasonValue(year, season),
        cover: cover.trim(),
        rating,
        comment: comment.trim(),
        episodes,
        tags,
        marks,
        format,
        status: watchStatus,
        // 「每部番就是一部作品」：没指定作品集时用标题作作品名，
        // 以后同作品的续季/剧场版才能通过标题相似度并进来。
        series: series.trim() || title.trim(),
        bangumiId: initial?.bangumiId,
        bangumiUrl: initial?.bangumiUrl,
        originalTitle: initial?.originalTitle,
        airDate: initial?.airDate,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const toggleMark = (mark: string) => {
    setMarks((current) =>
      current.includes(mark)
        ? current.filter((item) => item !== mark)
        : [...current, mark],
    );
  };

  const handleAddTag = () => {    if (tagInput.trim() && !tags.includes(tagInput.trim())) {
      setTags([...tags, tagInput.trim()]);
      setTagInput("");
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setTags(tags.filter((tag) => tag !== tagToRemove));
  };

  const handleAddSuggestedTag = (tag: string) => {
    setTags((current) =>
      current.includes(tag) ? current : [...current, tag],
    );
  };

  const handleTagInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleAddTag();
    }
  };

  const inputClass =
    "ui-field min-h-11 w-full px-3 py-2.5 text-sm";
  const availableSuggestedTags = [
    ...new Set(suggestedTags.map((tag) => tag.trim()).filter(Boolean)),
  ].filter((tag) => !tags.includes(tag));

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {error && (
        <InlineFeedback tone="error" className="font-medium">
          {error}
        </InlineFeedback>
      )}

      {/* Title */}
      <div>
        <label
          className="mb-2 block text-sm font-bold text-[var(--ink)]"
          htmlFor="anime-form-title"
        >
          标题 <span className="text-[var(--danger)]">*</span>
        </label>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className={inputClass}
          placeholder="例如：葬送的芙莉莲"
          id="anime-form-title"
        />
      </div>

      {/* Year + Season + Episodes + Format */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div>
          <label
            className="mb-2 block text-sm font-bold text-[var(--ink)]"
            htmlFor="anime-form-year"
          >
            年份
          </label>
          <input
            type="number"
            value={year}
            onChange={(e) => setYear(Math.min(9999, Math.max(0, parseInt(e.target.value) || CURRENT_YEAR)))}
            className={inputClass}
            placeholder="例如：2024"
            min={0}
            max={9999}
            id="anime-form-year"
          />
        </div>
        <div>
          <label
            className="mb-2 block text-sm font-bold text-[var(--ink)]"
            htmlFor="anime-form-season"
          >
            季度
          </label>
          <select
            value={season}
            onChange={(e) => setSeason(e.target.value)}
            className={`${inputClass} appearance-none`}
            id="anime-form-season"
          >
            {SEASONS.map((s) => (
              <option key={s.value} value={s.value} className="bg-white text-gray-900">
                {s.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label
            className="mb-2 block text-sm font-bold text-[var(--ink)]"
            htmlFor="anime-form-episodes"
          >
            话数
          </label>
          <input
            type="number"
            value={episodes}
            onChange={(e) => setEpisodes(Math.max(0, parseInt(e.target.value) || 0))}
            className={inputClass}
            min={0}
            id="anime-form-episodes"
          />
        </div>
        <div>
          <span className="mb-2 block text-sm font-bold text-[var(--ink)]">
            类型
          </span>
          <div
            aria-label="类型"
            className="grid min-h-11 grid-cols-2 gap-1 rounded-xl border border-[rgba(91,83,112,0.16)] bg-white/75 p-1"
            role="group"
          >
            {ARCHIVE_FORMATS.map((item) => {
              const active = format === item.id;
              return (
                <button
                  aria-pressed={active}
                  className={`rounded-lg text-xs font-bold transition ${
                    active
                      ? "bg-[var(--accent-soft)] text-[var(--accent-strong)] shadow-sm"
                      : "text-[var(--ink-muted)] hover:bg-white"
                  }`}
                  key={item.id}
                  onClick={() => setFormat(item.id)}
                  type="button"
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Cover URL */}
      <div>
        <label
          className="mb-2 block text-sm font-bold text-[var(--ink)]"
          htmlFor="anime-form-cover"
        >
          封面图片链接
        </label>
        <input
          type="url"
          value={cover}
          onChange={(e) => setCover(e.target.value)}
          className={inputClass}
          placeholder="https://..."
          id="anime-form-cover"
        />
        {cover && (
          <div className="relative mt-3 aspect-[2/3] w-20 overflow-hidden rounded-xl border border-white/70 bg-white/40 shadow-sm">
            <Image
              src={cover}
              alt="封面预览"
              className="object-cover"
              fill
              sizes="80px"
              unoptimized
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = "none";
              }}
            />
          </div>
        )}
      </div>

      {/* Watch Status */}
      <div>
        <span className="mb-2 block text-sm font-bold text-[var(--ink)]">
          观看状态
        </span>
        <div className="flex flex-wrap items-center gap-3">
          <div
            aria-label="观看状态"
            className="inline-grid min-h-11 grid-cols-2 gap-1 rounded-xl border border-[rgba(91,83,112,0.16)] bg-white/75 p-1"
            role="group"
          >
            {ARCHIVE_STATUSES.map((item) => {
              const active = watchStatus === item.id;
              return (
                <button
                  aria-pressed={active}
                  className={`rounded-lg px-4 text-xs font-bold transition ${
                    active
                      ? item.id === "watching"
                        ? "bg-[var(--info-soft)] text-[var(--info)] shadow-sm"
                        : "bg-[var(--accent-soft)] text-[var(--accent-strong)] shadow-sm"
                      : "text-[var(--ink-muted)] hover:bg-white"
                  }`}
                  key={item.id}
                  onClick={() => {
                    setWatchStatus(item.id);
                    if (item.id === "watching" && initial?.rating === undefined) {
                      setRating(0);
                    } else if (item.id === "watched" && rating === 0) {
                      setRating(5);
                    }
                  }}
                  type="button"
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-[var(--ink-subtle)]">
            {watchStatus === "watching"
              ? "会展示在首页顶部的「正在追」展位，可暂不评分。"
              : "归入正式已看完档案墙。"}
          </p>
        </div>
      </div>

      {/* Rating Slider */}
      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <label
            className="block text-sm font-bold text-[var(--ink)]"
            htmlFor="anime-form-rating"
          >
            评分：
            <span className="text-base font-black text-[var(--warning)]">
              {rating > 0 ? rating.toFixed(1) : "暂未评分"}
            </span>
          </label>
          {watchStatus === "watching" && rating > 0 && (
            <button
              className="text-xs font-semibold text-[var(--ink-muted)] underline hover:text-[var(--accent-strong)]"
              onClick={() => setRating(0)}
              type="button"
            >
              设为暂不评分
            </button>
          )}
        </div>
        <div className="flex items-center gap-3">
          <input
            type="range"
            min={watchStatus === "watching" ? "0" : "1"}
            max="10"
            step="0.5"
            value={rating}
            onChange={(e) => setRating(parseFloat(e.target.value))}
            className="h-2 flex-1 cursor-pointer appearance-none rounded-lg bg-gradient-to-r from-pink-300 to-blue-300 accent-[var(--accent)]"
            id="anime-form-rating"
          />
          <div className="flex items-center gap-1 text-xs text-[var(--ink-subtle)]">
            <span>{watchStatus === "watching" ? "0" : "1"}</span>
            <span>-</span>
            <span>10</span>
          </div>
        </div>
        {/* Visual stars for rating */}
        <div className="mt-2 flex items-center gap-0.5">
          {Array.from({ length: 5 }, (_, i) => {
            const threshold = (i + 1) * 2;
            const full = rating >= threshold;
            const half = !full && rating >= threshold - 1;
            
            return (
              <svg
                key={i}
                viewBox="0 0 24 24"
                className={`w-5 h-5 ${full ? 'text-yellow-500' : half ? 'text-yellow-500' : 'text-gray-300'}`}
                fill="currentColor"
                style={half ? { clipPath: 'inset(0 50% 0 0)' } : undefined}
              >
                <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
              </svg>
            );
          })}
        </div>
      </div>

      {/* Tags */}
      <div>
        <label
          className="mb-2 block text-sm font-bold text-[var(--ink)]"
          htmlFor="anime-form-tag-input"
        >
          标签
        </label>
        {availableSuggestedTags.length > 0 && (
          <div className="mb-3">
            <p className="mb-2 text-xs text-[var(--ink-muted)]">Bangumi 推荐标签（点击选择）</p>
            <div className="flex flex-wrap gap-2">
              {availableSuggestedTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => handleAddSuggestedTag(tag)}
                  className="ui-chip min-h-9 px-3"
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="flex gap-2 mb-2">
          <input
            type="text"
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={handleTagInputKeyDown}
            className={`${inputClass} flex-1`}
            placeholder="输入标签后按回车或点击添加"
            id="anime-form-tag-input"
          />
          <button
            type="button"
            onClick={handleAddTag}
            className="ui-button ui-button-primary whitespace-nowrap rounded-xl"
          >
            添加
          </button>
        </div>
        {tags.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {tags.map((tag, index) => (
              <span
                key={index}
                className="ui-chip ui-chip-active group gap-1.5 px-3"
              >
                {tag}
                <button
                  type="button"
                  onClick={() => handleRemoveTag(tag)}
                  className="ml-0.5 flex h-6 w-6 items-center justify-center rounded-full text-[var(--ink-subtle)] transition-colors hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                  title="删除标签"
                >
                  <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Series */}
      <div>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold text-[var(--ink)]">作品</span>
          <span className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[rgba(219,79,135,0.3)] bg-[var(--accent-soft)] px-3 text-xs font-bold text-[var(--accent-strong)]">
            {series || "（用标题）"}
            <button
              aria-label="改用自己的作品名"
              className="text-[var(--accent-strong)]"
              onClick={() => setSeries("")}
              type="button"
            >
              ×
            </button>
          </span>
          <button
            className="ui-button ui-button-secondary min-h-8 px-3 text-xs"
            onClick={() => setShowSeriesPicker((open) => !open)}
            type="button"
          >
            {showSeriesPicker ? "收起" : "归入已有作品"}
          </button>
        </div>

        {/* 标题像已有作品时给出的一键归集：点一下即可，不用自己打名字。 */}
        {!series && seriesSuggestions.length > 0 && (
          <div className="mb-2 rounded-xl border border-[rgba(219,79,135,0.24)] bg-[var(--accent-soft)] p-3">
            <p className="text-xs font-semibold text-[var(--accent-strong)]">
              疑似已有同作品：
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {seriesSuggestions.map((match) => (
                <button
                  className="ui-chip ui-chip-active px-3 text-xs"
                  key={match.series}
                  onClick={() => setSeries(match.series)}
                  type="button"
                >
                  归入《{match.series}》
                </button>
              ))}
              <button
                className="ui-chip px-3 text-xs"
                onClick={() =>
                  setDismissedSuggestions((current) => [
                    ...current,
                    ...seriesSuggestions.map((m) => m.series),
                  ])
                }
                type="button"
              >
                都不是，自成一部
              </button>
            </div>
          </div>
        )}

        {showSeriesPicker && (
          <div className="rounded-xl border border-white/85 bg-white/70 p-3">
            <input
              aria-label="搜索作品集"
              className={inputClass}
              onChange={(e) => setSeriesQuery(e.target.value)}
              placeholder="搜索已有作品集…"
              type="search"
              value={seriesQuery}
            />
            <div className="mt-2 flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
              {knownSeriesOptions
                .filter((name) =>
                  seriesQuery.trim()
                    ? name.includes(seriesQuery.trim())
                    : true,
                )
                .map((name) => (
                  <button
                    className="ui-chip px-3 text-xs"
                    key={name}
                    onClick={() => {
                      setSeries(name);
                      setShowSeriesPicker(false);
                      setSeriesQuery("");
                    }}
                    type="button"
                  >
                    {name}
                  </button>
                ))}
              {knownSeriesOptions.filter((name) =>
                seriesQuery.trim() ? name.includes(seriesQuery.trim()) : true,
              ).length === 0 && (
                <p className="text-xs text-[var(--ink-subtle)]">
                  没有匹配的作品集
                </p>
              )}
            </div>
          </div>
        )}

        <p className="mt-2 text-[11px] text-[var(--ink-subtle)]">
          每部番就是一部作品，默认直接用自己的标题。以后录同一作品的前季、
          续季、剧场版或 OVA 时，标题能被认出来就会自动并进来，标记也按
          整部作品生效。
        </p>
      </div>

      {/* Marks */}
      <fieldset>
        <legend className="mb-2 block text-sm font-bold text-[var(--ink)]">
          标记
        </legend>
        <div className="flex flex-wrap gap-2">
          {ARCHIVE_MARKS.map((mark) => {
            const checked = marks.includes(mark.id);
            return (
              <label
                className={`ui-chip cursor-pointer px-3 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-pink-300 ${
                  checked ? "ui-chip-active" : ""
                }`}
                key={mark.id}
                title={mark.hint}
              >
                <input
                  checked={checked}
                  className="sr-only"
                  onChange={() => toggleMark(mark.id)}
                  type="checkbox"
                />
                {mark.label}
              </label>
            );
          })}
        </div>
        <p className="mt-2 text-[11px] text-[var(--ink-subtle)]">
          标记会显示在公开档案的海报卡片上，也可以被访客筛选。
        </p>
      </fieldset>

      {/* Comment */}
      <div>
        <label
          className="mb-2 block text-sm font-bold text-[var(--ink)]"
          htmlFor="anime-form-comment"
        >
          短评
        </label>
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          rows={3}
          className={`${inputClass} resize-none`}
          placeholder="写下你的感受..."
          id="anime-form-comment"
        />
      </div>

      {/* Buttons */}
      <div className="flex gap-3 pt-2">
        <button
          type="submit"
          disabled={saving}
          className="ui-button ui-button-primary flex-1 rounded-xl"
        >
          {saving
            ? "保存中..."
            : submitLabel || (initial ? "更新" : "添加")}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="ui-button ui-button-secondary rounded-xl px-4"
        >
          取消
        </button>
      </div>
    </form>
  );
}
