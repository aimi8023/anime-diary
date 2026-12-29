"use client";

import { useEffect, useRef } from "react";
import type { Anime } from "@/lib/types";
import type { ArchiveCardGroup, ArchiveFilters } from "@/lib/archive/types";
import { groupArchive, groupWorksByOrder } from "@/lib/archive/filter";
import type { ArchiveWork } from "@/lib/archive/works";
import { formatSeasonLabel } from "@/lib/season-label";
import ArchiveAnimeCard from "./archive-anime-card";
import ArchiveWorkCard from "./archive-work-card";
import { archiveGroupDomId, groupAccentColor } from "./visual-tone";

interface ArchiveResultsProps {
  records: Anime[];
  /** 「作品」分类下已聚合好的作品；单作分类传空数组。 */
  works: ArchiveWork[];
  filters: ArchiveFilters;
  onSelect: (anime: Anime) => void;
  onClearFilters: () => void;
  /** 可选：外层已算好的分组，避免重复分组计算。 */
  groups?: ArchiveCardGroup[];
  /** 渐进渲染控制：只先挂载前 N 组，滚动接近底部时自动追加下一批。 */
  visibleGroupCount?: number;
  onLoadMore?: () => void;
}

// 列数与 ArchiveAnimeCard 中 CoverImage 的 sizes 档位保持一致：2/3/4/6/7。
const GRID_CLASS =
  "grid grid-cols-2 gap-3 min-[420px]:grid-cols-3 sm:grid-cols-4 sm:gap-4 lg:grid-cols-6 xl:grid-cols-7";
/** 首屏第一组最多预加载前 7 张海报（刚好铺满大屏第一排），其余全走原生懒加载。 */
const EAGER_FIRST_ROW_COUNT = 7;

function GroupHeading({
  groupKey,
  label,
  countText,
  groupMode,
}: {
  groupKey: string;
  label: string;
  countText: string;
  groupMode: ArchiveFilters["group"];
}) {
  const accentColor = groupAccentColor(groupKey, groupMode);
  return (
    <div className="mb-3.5 flex items-center gap-3">
      <div className="inline-flex shrink-0 items-center gap-2 rounded-full border border-white/85 bg-white/84 px-3.5 py-1.5 shadow-[0_4px_14px_rgba(48,37,74,0.06),inset_0_1px_0_rgba(255,255,255,0.95)]">
        <span
          aria-hidden="true"
          className="h-2 w-2 rounded-full"
          style={{ backgroundColor: accentColor }}
        />
        <h3 className="text-[15px] font-extrabold tracking-tight text-[var(--ink)]">
          {label}
        </h3>
      </div>
      <span
        aria-hidden="true"
        className="h-px flex-1 bg-gradient-to-r from-white/90 via-white/55 to-transparent"
      />
      <span className="shrink-0 rounded-full border border-white/80 bg-white/74 px-2.5 py-1 text-[11px] font-bold tabular-nums text-[var(--ink-muted)] shadow-sm">
        {countText}
      </span>
    </div>
  );
}

function LoadMoreSentinel({
  remainingGroups,
  remainingItems,
  unitLabel,
  onLoadMore,
}: {
  remainingGroups: number;
  remainingItems: number;
  unitLabel: string;
  onLoadMore: () => void;
}) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const onLoadMoreRef = useRef(onLoadMore);
  useEffect(() => {
    onLoadMoreRef.current = onLoadMore;
  });

  // 提前 600px 触发下一批挂载，让正常往下滚动完全无感。
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onLoadMoreRef.current();
        }
      },
      { rootMargin: "600px 0px" },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [remainingGroups]);

  return (
    <div
      className="flex flex-col items-center justify-center pt-2"
      ref={sentinelRef}
    >
      <button
        className="ui-button ui-button-secondary px-5 text-xs font-bold"
        onClick={onLoadMore}
        type="button"
      >
        加载更多（还有 {remainingGroups} 个分组 · {remainingItems} {unitLabel}）
      </button>
    </div>
  );
}

export default function ArchiveResults({
  records,
  works,
  filters,
  onSelect,
  onClearFilters,
  groups: precomputedGroups,
  visibleGroupCount,
  onLoadMore,
}: ArchiveResultsProps) {
  if (records.length === 0) {
    return (
      <div className="ui-panel-strong border-dashed px-6 py-16 text-center">
        <span
          aria-hidden="true"
          className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[var(--info-soft)] text-xl text-[var(--info)]"
        >
          ⌕
        </span>
        <h2 className="mt-4 font-bold text-[var(--ink)]">
          没有匹配的记录
        </h2>
        <p className="mt-2 text-sm text-[var(--ink-muted)]">
          可以减少筛选条件，或者换一个关键词。
        </p>
        <button
          className="ui-button ui-button-primary mt-5"
          onClick={onClearFilters}
          type="button"
        >
          清除筛选
        </button>
      </div>
    );
  }

  const isWorkScope = filters.scope === "work";
  const allGroups =
    precomputedGroups ??
    (isWorkScope
      ? groupWorksByOrder(works, filters)
      : groupArchive(records, filters));

  const limit =
    visibleGroupCount !== undefined
      ? Math.max(1, visibleGroupCount)
      : allGroups.length;
  const visibleGroups = allGroups.slice(0, limit);
  const hiddenGroups = allGroups.slice(limit);
  const remainingItems = hiddenGroups.reduce(
    (sum, group) => sum + (isWorkScope ? group.works.length : group.records.length),
    0,
  );
  const showSeasonLabel = !isWorkScope && filters.group === "rating";

  return (
    <div className="space-y-9">
      {visibleGroups.map((group, groupIndex) => (
        <section
          aria-label={group.label}
          className={`scroll-mt-20 ${groupIndex > 0 ? "ui-archive-group" : ""}`}
          id={archiveGroupDomId(group.key)}
          key={group.key}
        >
          <GroupHeading
            countText={
              isWorkScope
                ? `${group.works.length} 部作品`
                : `${group.records.length} 部`
            }
            groupKey={group.key}
            groupMode={filters.group}
            label={group.label}
          />
          <div className={GRID_CLASS}>
            {isWorkScope
              ? group.works.map((work, index) => (
                  <ArchiveWorkCard
                    eager={groupIndex === 0 && index < EAGER_FIRST_ROW_COUNT}
                    index={index}
                    key={work.key}
                    onSelect={onSelect}
                    work={work}
                  />
                ))
              : group.records.map((anime, index) => (
                  <ArchiveAnimeCard
                    anime={anime}
                    eager={groupIndex === 0 && index < EAGER_FIRST_ROW_COUNT}
                    index={index}
                    key={anime.id}
                    onSelect={onSelect}
                    seasonLabel={
                      showSeasonLabel
                        ? formatSeasonLabel(anime.season)
                        : undefined
                    }
                  />
                ))}
          </div>
        </section>
      ))}

      {hiddenGroups.length > 0 && onLoadMore && (
        <LoadMoreSentinel
          onLoadMore={onLoadMore}
          remainingGroups={hiddenGroups.length}
          remainingItems={remainingItems}
          unitLabel={isWorkScope ? "部作品" : "部"}
        />
      )}
    </div>
  );
}
