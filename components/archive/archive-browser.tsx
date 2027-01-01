"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Anime } from "@/lib/types";
import {
  countActiveArchiveFilters,
  DEFAULT_ARCHIVE_FILTERS,
  filterAnimeByWorks,
  getArchiveOptions,
  groupArchive,
  groupWorksByOrder,
  parseArchiveFilters,
  serializeArchiveFilters,
} from "@/lib/archive/filter";
import { isWatchingStatus } from "@/lib/anime/status";
import type {
  ArchiveFilters,
  ArchiveStats,
} from "@/lib/archive/types";
import ActiveFilters from "./active-filters";
import ArchiveHero from "./archive-hero";
import AnimeDetailDialog from "./anime-detail-dialog";
import ArchiveJumpNav from "./archive-jump-nav";
import ArchiveResults from "./archive-results";
import ArchiveSearchBar from "./archive-search-bar";
import WatchingShowcase from "./watching-showcase";
import { groupIntoWorks, workKey } from "@/lib/archive/works";

/** 作品内条目按播出档期从早到晚。 */
function compareEntrySeason(a: Anime, b: Anime): number {
  const rank = (season: string) => {
    const match = season.match(/^(\d{4})(春|夏|秋|冬)$/);
    if (!match) return 0;
    const order = { 春: 1, 夏: 4, 秋: 7, 冬: 10 }[match[2]] ?? 0;
    return Number(match[1]) * 100 + order;
  };
  return (
    rank(a.season) - rank(b.season) ||
    a.title.localeCompare(b.title, "zh-CN")
  );
}

const INITIAL_VISIBLE_GROUPS = 6;
const LOAD_MORE_GROUP_STEP = 6;

interface ArchiveBrowserProps {
  records: Anime[];
  initialFilters: ArchiveFilters;
  stats: ArchiveStats;
}

export default function ArchiveBrowser({
  records,
  initialFilters,
  stats,
}: ArchiveBrowserProps) {
  const [filters, setFilters] = useState(initialFilters);
  const [queryDraft, setQueryDraft] = useState(initialFilters.q);
  const searchInputRef = useRef<HTMLInputElement>(null);
  // 只记住选中 id：筛选结果变化时自动派生记录与相邻关系。
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const options = useMemo(() => getArchiveOptions(records), [records]);
  // 正在追与已看完彻底分层：顶部专属展位展示正在追，下方正式归档只展示已看完。
  const watchingRecords = useMemo(
    () => records.filter((anime) => isWatchingStatus(anime.status)),
    [records],
  );
  const watchedRecords = useMemo(
    () => records.filter((anime) => !isWatchingStatus(anime.status)),
    [records],
  );
  const isFiltered = countActiveArchiveFilters(filters) > 0;
  // 筛选同时作用于正在追和已看完：顶部搜索正在追的新番同样立刻命中。
  const filteredWatching = useMemo(
    () => filterAnimeByWorks(watchingRecords, filters),
    [filters, watchingRecords],
  );
  // 正式归档的筛选结果始终基于全量已看完记录实时计算，不受下方分批展示限制。
  const filteredRecords = useMemo(
    () => filterAnimeByWorks(watchedRecords, filters),
    [filters, watchedRecords],
  );
  // 同一批数据的两种显示：单作一条一卡，作品按 series 合并。
  const works = useMemo(() => groupIntoWorks(filteredRecords), [filteredRecords]);
  const displayGroups = useMemo(
    () =>
      filters.scope === "work"
        ? groupWorksByOrder(works, filters)
        : groupArchive(filteredRecords, filters),
    [filteredRecords, filters, works],
  );

  // 分批展示数绑定当前筛选键：筛选、视角或排序变化时自动回到首批 6 组。
  const filterKey = useMemo(
    () => serializeArchiveFilters(filters).toString(),
    [filters],
  );
  const [expandState, setExpandState] = useState<{
    key: string;
    count: number;
  }>({ key: filterKey, count: INITIAL_VISIBLE_GROUPS });
  const visibleGroupCount =
    expandState.key === filterKey ? expandState.count : INITIAL_VISIBLE_GROUPS;

  const handleLoadMoreGroups = useCallback(() => {
    setExpandState((current) => {
      const base =
        current.key === filterKey ? current.count : INITIAL_VISIBLE_GROUPS;
      return {
        key: filterKey,
        count: Math.min(displayGroups.length, base + LOAD_MORE_GROUP_STEP),
      };
    });
  }, [displayGroups.length, filterKey]);

  const handleEnsureGroupVisible = useCallback(
    (groupKey: string) => {
      const targetIndex = displayGroups.findIndex(
        (group) => group.key === groupKey,
      );
      if (targetIndex < 0) return;
      const needed = Math.min(displayGroups.length, targetIndex + 3);
      setExpandState((current) => {
        const base =
          current.key === filterKey ? current.count : INITIAL_VISIBLE_GROUPS;
        return needed > base ? { key: filterKey, count: needed } : current;
      });
    },
    [displayGroups, filterKey],
  );
  // 弹窗上下部切换与当前视图保持一致：单作按条目序列，作品按作品代表条目序列。
  const navEntries = useMemo(
    () =>
      filters.scope === "work"
        ? displayGroups.flatMap((group) =>
            group.works.map((work) => work.records[work.records.length - 1]),
          )
        : filteredRecords,
    [displayGroups, filteredRecords, filters.scope],
  );
  const selectedAnime = useMemo(
    () =>
      selectedId
        ? filteredRecords.find((anime) => anime.id === selectedId) ??
          records.find((anime) => anime.id === selectedId) ??
          null
        : null,
    [filteredRecords, records, selectedId],
  );
  const activeNavList = useMemo(
    () =>
      selectedAnime && isWatchingStatus(selectedAnime.status)
        ? filteredWatching
        : navEntries,
    [filteredWatching, navEntries, selectedAnime],
  );
  const selectedIndex = useMemo(() => {
    if (!selectedAnime) return -1;
    const exact = activeNavList.findIndex(
      (anime) => anime.id === selectedAnime.id,
    );
    if (exact >= 0) return exact;
    if (filters.scope === "work" && !isWatchingStatus(selectedAnime.status)) {
      const targetKey = workKey(selectedAnime);
      return activeNavList.findIndex((anime) => workKey(anime) === targetKey);
    }
    return -1;
  }, [activeNavList, filters.scope, selectedAnime]);
  // 同作品的其他条目取自全量记录：即使当前筛选（如年份）只命中其中一季，
  // 作品详情也应当完整。
  const selectedSiblings = useMemo(() => {
    if (!selectedAnime) return [];
    const key = workKey(selectedAnime);
    return records
      .filter(
        (item) => item.id !== selectedAnime.id && workKey(item) === key,
      )
      .sort(compareEntrySeason);
  }, [records, selectedAnime]);

  const navigateSelection = useCallback(
    (delta: 1 | -1) => {
      if (selectedIndex === -1) return;
      const next = selectedIndex + delta;
      if (next < 0 || next >= activeNavList.length) return;
      setSelectedId(activeNavList[next].id);
    },
    [activeNavList, selectedIndex],
  );

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      const nextQuery = queryDraft.trim();
      setFilters((current) =>
        current.q === nextQuery ? current : { ...current, q: nextQuery },
      );
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [queryDraft]);

  useEffect(() => {
    function restoreFromHistory() {
      const params = new URLSearchParams(window.location.search);
      const restored = parseArchiveFilters(params);
      setFilters(restored);
      setQueryDraft(restored.q);
      const deepLinkId = params.get("anime");
      setSelectedId(
        deepLinkId && records.some((anime) => anime.id === deepLinkId)
          ? deepLinkId
          : null,
      );
    }

    window.addEventListener("popstate", restoreFromHistory);
    return () => window.removeEventListener("popstate", restoreFromHistory);
  }, [records]);

  // 筛选条件与选中记录只写入浏览器历史，不触发服务端重新渲染：
  // 全部记录已随首屏下发，Next.js 会同步 useSearchParams 消费方（导航徽标）。
  useEffect(() => {
    const params = serializeArchiveFilters(filters);
    if (selectedId) params.set("anime", selectedId);
    const search = params.toString();
    const target = search ? `/?${search}` : "/";
    if (
      `${window.location.pathname}${window.location.search}` === target
    ) {
      return;
    }
    window.history.replaceState(null, "", target);
  }, [filters, selectedId]);

  // 支持 /?anime=id 深链：参数在首次渲染时捕获，避免与 URL 同步竞争，
  // 放进宏任务应用以满足“不在 effect 体内同步 setState”的约束。
  const [initialDeepLinkId] = useState(() =>
    typeof window === "undefined"
      ? null
      : new URLSearchParams(window.location.search).get("anime"),
  );

  useEffect(() => {
    if (!initialDeepLinkId) return;
    const timer = window.setTimeout(() => {
      setSelectedId(
        (current) =>
          current ??
          (records.some((anime) => anime.id === initialDeepLinkId)
            ? initialDeepLinkId
            : null),
      );
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialDeepLinkId, records]);

  // 快捷键：首页非输入状态按 "/" 快速聚焦搜索框，搜索框内按 Escape 失焦。
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (selectedId) return;
      const target = event.target as HTMLElement | null;
      const isEditable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;

      if (event.key === "/" && !isEditable && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (
        event.key === "Escape" &&
        document.activeElement === searchInputRef.current
      ) {
        searchInputRef.current?.blur();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedId]);

  function updateFilters(patch: Partial<ArchiveFilters>) {
    setFilters((current) => ({ ...current, ...patch }));
  }

  function toggleMark(mark: string) {
    setFilters((current) => ({
      ...current,
      marks: current.marks.includes(mark)
        ? current.marks.filter((item) => item !== mark)
        : [...current.marks, mark],
    }));
  }

  function clearFilters() {
    setQueryDraft("");
    // 排列维度与方向是浏览偏好，清除筛选时保持不变。
    setFilters((current) => ({
      ...DEFAULT_ARCHIVE_FILTERS,
      direction: current.direction,
      group: current.group,
    }));
  }

  function removeFilter(key: keyof ArchiveFilters, value?: string) {
    if (key === "q") setQueryDraft("");
    setFilters((current) => {
      if (key === "marks") {
        return {
          ...current,
          marks: current.marks.filter((mark) => mark !== value),
        };
      }
      const defaults = DEFAULT_ARCHIVE_FILTERS;
      return { ...current, [key]: defaults[key] };
    });
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-7 lg:py-8">
      <ArchiveHero stats={stats} />
      <ArchiveSearchBar
        filters={filters}
        inputRef={searchInputRef}
        onFilterChange={updateFilters}
        onQueryChange={setQueryDraft}
        onToggleMark={toggleMark}
        options={options}
        queryDraft={queryDraft}
      />
      <WatchingShowcase
        isFiltered={isFiltered}
        onSelect={(anime) => setSelectedId(anime.id)}
        records={filteredWatching}
      />
      <ActiveFilters
        filters={filters}
        onClear={clearFilters}
        onDirectionChange={(direction) => updateFilters({ direction })}
        onGroupChange={(group) => updateFilters({ group })}
        onRemove={removeFilter}
        onScopeChange={(scope) => updateFilters({ scope })}
        resultCount={
          filters.scope === "work" ? works.length : filteredRecords.length
        }
        soloCount={filteredRecords.length}
        workCount={works.length}
      />

      {records.length === 0 ? (
        <section className="ui-panel-strong mx-auto max-w-2xl px-6 py-16 text-center">
          <span
            aria-hidden="true"
            className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-[var(--accent-soft)] text-2xl text-[var(--accent-strong)]"
          >
            ◌
          </span>
          <h2 className="mt-5 text-xl font-bold text-[var(--ink)]">
            还没有建立追番档案
          </h2>
          <p className="mt-2 text-sm text-[var(--ink-muted)]">
            添加第一条记录后，属于你的季度回忆会从这里开始。
          </p>
        </section>
      ) : filteredRecords.length === 0 && filteredWatching.length > 0 ? (
        <section
          className="ui-panel px-6 py-10 text-center"
          id="archive"
        >
          <p className="text-sm font-bold text-[var(--ink)]">
            {isFiltered
              ? "以上为「正在追」中的匹配结果，已看完档案中暂无匹配"
              : "已看完档案暂无记录，追完上方新番后会自动归档到这里"}
          </p>
        </section>
      ) : (
        <section id="archive">
          <ArchiveResults
            filters={filters}
            groups={displayGroups}
            onClearFilters={clearFilters}
            onLoadMore={handleLoadMoreGroups}
            onSelect={(anime) => setSelectedId(anime.id)}
            records={filteredRecords}
            visibleGroupCount={visibleGroupCount}
            works={filters.scope === "work" ? works : []}
          />
          <ArchiveJumpNav
            groupMode={filters.group}
            groups={displayGroups}
            onEnsureGroupVisible={handleEnsureGroupVisible}
            renderedGroupCount={visibleGroupCount}
          />
        </section>
      )}
      <AnimeDetailDialog
        anime={selectedAnime}
        onClose={() => setSelectedId(null)}
        onFilterFormat={(format) => {
          setSelectedId(null);
          setQueryDraft("");
          setFilters((current) => ({
            ...DEFAULT_ARCHIVE_FILTERS,
            direction: current.direction,
            group: current.group,
            scope: current.scope,
            format,
          }));
        }}
        onFilterMark={(mark) => {
          setSelectedId(null);
          setQueryDraft("");
          setFilters((current) => ({
            ...DEFAULT_ARCHIVE_FILTERS,
            direction: current.direction,
            group: current.group,
            scope: current.scope,
            marks: [mark],
          }));
        }}
        onFilterSeason={(rawSeason) => {
          const match = rawSeason.match(/^(\d{4})([春夏秋冬])$/);
          if (!match) return;
          setSelectedId(null);
          setQueryDraft("");
          setFilters((current) => ({
            ...DEFAULT_ARCHIVE_FILTERS,
            direction: current.direction,
            group: current.group,
            scope: current.scope,
            year: match[1],
            season: match[2] as ArchiveFilters["season"],
          }));
        }}
        onNavigate={
          activeNavList.length > 1 && selectedIndex >= 0
            ? navigateSelection
            : undefined
        }
        onSelectSibling={(entry) => setSelectedId(entry.id)}
        position={
          selectedAnime && selectedIndex >= 0
            ? { index: selectedIndex, total: activeNavList.length }
            : null
        }
        sharePath={selectedAnime ? `/?anime=${selectedAnime.id}` : null}
        siblings={selectedSiblings}
      />
  </div>
);
}
