"use client";

import { useMemo } from "react";
import type { RefObject } from "react";
import type {
  ArchiveFilters,
  ArchiveOptions,
} from "@/lib/archive/types";
import { ARCHIVE_FORMATS } from "@/lib/anime/format";
import { ARCHIVE_MARKS } from "@/lib/anime/marks";
import { seasonMonthLabel } from "@/lib/season-label";
import ArchiveSelect from "./archive-select";
import { getMarkTone } from "./visual-tone";

interface ArchiveSearchBarProps {
  filters: ArchiveFilters;
  options: ArchiveOptions;
  queryDraft: string;
  onQueryChange: (value: string) => void;
  onFilterChange: (patch: Partial<ArchiveFilters>) => void;
  onToggleMark: (mark: string) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
}

const seasons: Array<ArchiveFilters["season"]> = ["春", "夏", "秋", "冬"];
const ratingOptions = [
  { value: "", label: "不限" },
  ...Array.from({ length: 19 }, (_, index) => {
    const score = 10 - index / 2;
    return { value: String(score), label: `${score} 分及以上` };
  }),
];

/**
 * 首页内联搜索区：首行融合关键词输入与水光年份/评分选择器，
 * 次行并排季度快切与语义色标记，压缩首屏高度让海报墙更早呈现。
 */
export default function ArchiveSearchBar({
  filters,
  options,
  queryDraft,
  onQueryChange,
  onFilterChange,
  onToggleMark,
  inputRef,
}: ArchiveSearchBarProps) {
  const yearOptions = useMemo(
    () => [
      { value: "", label: "全部" },
      ...options.years.map((year) => ({ value: year, label: year })),
    ],
    [options.years],
  );

  return (
    <section
      aria-label="搜索与筛选"
      className="ui-panel-strong relative z-20 mb-4 px-3.5 py-3 sm:px-4 sm:py-3.5"
      role="search"
    >
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
        <div className="relative min-w-0 flex-1">
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 h-[17px] w-[17px] -translate-y-1/2 text-[var(--ink-subtle)]"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            viewBox="0 0 24 24"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m16.25 16.25 4 4" strokeLinecap="round" />
          </svg>
          <input
            aria-label="搜索标题或感想"
            className="archive-search-input ui-field min-h-11 h-11 w-full rounded-full pl-10 pr-11 text-sm font-semibold sm:text-[15px]"
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="搜索标题或感想，输入即筛选"
            ref={inputRef}
            type="search"
            value={queryDraft}
          />
          {queryDraft ? (
            <button
              aria-label="清除关键词"
              className="ui-icon-button absolute right-0.5 top-0 h-11 w-11 text-lg text-[var(--ink-subtle)] hover:text-[var(--ink)]"
              onClick={() => onQueryChange("")}
              type="button"
            >
              <span aria-hidden="true">×</span>
            </button>
          ) : (
            <kbd
              aria-hidden="true"
              className="pointer-events-none absolute right-3.5 top-1/2 hidden -translate-y-1/2 rounded-md border border-[rgba(91,83,112,0.16)] bg-white/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--ink-subtle)] sm:inline-block"
            >
              /
            </kbd>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 lg:shrink-0">
          <div className="flex items-center gap-1.5">
            <label
              className="text-xs font-bold text-[var(--ink-muted)]"
              htmlFor="archive-year"
              id="archive-year-label"
            >
              年份
            </label>
            <ArchiveSelect
              align="right"
              id="archive-year"
              labelId="archive-year-label"
              minWidthClass="min-w-[82px]"
              onChange={(year) => onFilterChange({ year })}
              options={yearOptions}
              value={filters.year}
            />
          </div>

          <div className="flex items-center gap-1.5">
            <label
              className="text-xs font-bold text-[var(--ink-muted)]"
              htmlFor="archive-rating"
              id="archive-rating-label"
            >
              评分
            </label>
            <ArchiveSelect
              align="right"
              id="archive-rating"
              labelId="archive-rating-label"
              minWidthClass="min-w-[82px]"
              onChange={(nextValue) =>
                onFilterChange({
                  rating: nextValue ? Number(nextValue) : null,
                })
              }
              options={ratingOptions}
              value={filters.rating !== null ? String(filters.rating) : ""}
            />
          </div>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[rgba(91,83,112,0.08)] pt-2.5">
        <div
          aria-label="季度"
          className="flex items-center gap-2"
          role="group"
        >
          <span className="text-xs font-bold text-[var(--ink-muted)]">
            季度
          </span>
          <div className="flex gap-0.5 rounded-full border border-[rgba(91,83,112,0.1)] bg-[rgba(246,243,251,0.8)] p-0.5">
            <button
              aria-pressed={filters.season === ""}
              className={`min-h-8 rounded-full px-2.5 text-xs font-bold transition-all ${
                filters.season === ""
                  ? "bg-white text-[var(--accent-strong)] shadow-[0_2px_8px_rgba(52,40,78,0.1)]"
                  : "text-[var(--ink-muted)] hover:bg-white/65 hover:text-[var(--ink)]"
              }`}
              onClick={() => onFilterChange({ season: "" })}
              type="button"
            >
              全部
            </button>
            {seasons.map((season) => {
              const active = filters.season === season;
              return (
                <button
                  aria-pressed={active}
                  className={`min-h-8 rounded-full px-2.5 text-xs font-bold transition-all ${
                    active
                      ? "bg-white text-[var(--accent-strong)] shadow-[0_2px_8px_rgba(52,40,78,0.1)]"
                      : "text-[var(--ink-muted)] hover:bg-white/65 hover:text-[var(--ink)]"
                  }`}
                  key={season}
                  onClick={() => onFilterChange({ season })}
                  type="button"
                >
                  {seasonMonthLabel(season)}
                </button>
              );
            })}
          </div>
        </div>

        <span
          aria-hidden="true"
          className="hidden h-4 w-px bg-[rgba(91,83,112,0.14)] sm:block"
        />

        <div
          aria-label="类型"
          className="flex items-center gap-2"
          role="group"
        >
          <span className="text-xs font-bold text-[var(--ink-muted)]">
            类型
          </span>
          <div className="flex gap-0.5 rounded-full border border-[rgba(91,83,112,0.1)] bg-[rgba(246,243,251,0.8)] p-0.5">
            <button
              aria-pressed={filters.format === ""}
              className={`min-h-8 rounded-full px-2.5 text-xs font-bold transition-all ${
                filters.format === ""
                  ? "bg-white text-[var(--accent-strong)] shadow-[0_2px_8px_rgba(52,40,78,0.1)]"
                  : "text-[var(--ink-muted)] hover:bg-white/65 hover:text-[var(--ink)]"
              }`}
              onClick={() => onFilterChange({ format: "" })}
              type="button"
            >
              全部
            </button>
            {ARCHIVE_FORMATS.map((item) => {
              const active = filters.format === item.id;
              return (
                <button
                  aria-pressed={active}
                  className={`min-h-8 rounded-full px-2.5 text-xs font-bold transition-all ${
                    active
                      ? "bg-white text-[var(--accent-strong)] shadow-[0_2px_8px_rgba(52,40,78,0.1)]"
                      : "text-[var(--ink-muted)] hover:bg-white/65 hover:text-[var(--ink)]"
                  }`}
                  key={item.id}
                  onClick={() => onFilterChange({ format: item.id })}
                  type="button"
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <span
          aria-hidden="true"
          className="hidden h-4 w-px bg-[rgba(91,83,112,0.14)] sm:block"
        />

        <div
          aria-label="标记"
          className="flex flex-wrap items-center gap-x-2 gap-y-1.5"
          role="group"
        >
          <span className="text-xs font-bold text-[var(--ink-muted)]">标记</span>
          <div className="flex flex-wrap gap-1.5">
            {ARCHIVE_MARKS.map((mark) => {
              const active = filters.marks.includes(mark.id);
              const tone = getMarkTone(mark.id);
              return (
                <button
                  aria-pressed={active}
                  className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-bold transition-all ${
                    active
                      ? tone.chipActive
                      : `border-[rgba(91,83,112,0.12)] bg-white/75 text-[var(--ink-muted)] hover:bg-white ${tone.chipHover}`
                  }`}
                  key={mark.id}
                  onClick={() => onToggleMark(mark.id)}
                  title={mark.hint}
                  type="button"
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${tone.dot} ${
                      active ? "opacity-100" : "opacity-65"
                    }`}
                  />
                  {mark.label}
                </button>
              );
            })}
          </div>
          {filters.marks.length > 1 && (
            <span className="text-[11px] text-[var(--ink-subtle)]">
              同时选中多个按“且”筛选
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
