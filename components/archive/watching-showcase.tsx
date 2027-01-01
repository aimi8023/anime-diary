"use client";

import { useState } from "react";
import type { Anime } from "@/lib/types";
import { formatSeasonLabel } from "@/lib/season-label";
import ArchiveAnimeCard from "./archive-anime-card";

interface WatchingShowcaseProps {
  records: Anime[];
  isFiltered: boolean;
  onSelect: (anime: Anime) => void;
}

const GRID_CLASS =
  "grid grid-cols-2 gap-3 min-[420px]:grid-cols-3 sm:grid-cols-4 sm:gap-4 lg:grid-cols-6 xl:grid-cols-7";

/**
 * 首页顶部独立「正在追」专属展位：
 * 与下方已看完正式档案彻底分离；无在追记录时完全不渲染。
 */
export default function WatchingShowcase({
  records,
  isFiltered,
  onSelect,
}: WatchingShowcaseProps) {
  const [collapsed, setCollapsed] = useState(false);

  if (records.length === 0) return null;

  return (
    <section
      aria-label="正在追"
      className="ui-panel-strong relative mb-6 scroll-mt-20 overflow-hidden px-4 py-4 sm:px-5 sm:py-5"
      id="watching-showcase"
    >
      {/* 顶部柔和湖蓝-樱粉微光细线，一眼区隔于下方已看完档案 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-[var(--info)] via-[#7e72c8] to-[var(--accent)] opacity-80"
      />

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            aria-hidden="true"
            className="relative flex h-2.5 w-2.5 items-center justify-center"
          >
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--info)] opacity-45" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--info)]" />
          </span>
          <h2 className="text-base font-extrabold tracking-tight text-[var(--ink)] sm:text-[17px]">
            正在追
          </h2>
          <span className="rounded-full border border-[rgba(46,121,173,0.28)] bg-[var(--info-soft)] px-2.5 py-0.5 text-xs font-bold tabular-nums text-[var(--info)]">
            {records.length} 部
          </span>
          <span className="hidden text-xs text-[var(--ink-subtle)] sm:inline">
            {isFiltered
              ? "按当前筛选条件命中"
              : "追番进行中，看完后归入下方正式档案"}
          </span>
        </div>

        <button
          aria-expanded={!collapsed}
          className="ui-button ui-button-secondary min-h-8 px-3 py-1 text-xs"
          onClick={() => setCollapsed((value) => !value)}
          type="button"
        >
          {collapsed ? "展开" : "收起"}
        </button>
      </div>

      {!collapsed && (
        <div className={`${GRID_CLASS} mt-4`}>
          {records.map((anime, index) => (
            <ArchiveAnimeCard
              anime={anime}
              eager={index < 7}
              index={index}
              key={anime.id}
              onSelect={onSelect}
              seasonLabel={formatSeasonLabel(anime.season)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
