"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ArchiveCardGroup, ArchiveFilters } from "@/lib/archive/types";
import { archiveGroupDomId } from "./visual-tone";

interface JumpItem {
  id: string;
  label: string;
  targetIds: string[];
  firstTargetId: string;
  firstGroupKey: string;
}

interface ArchiveJumpNavProps {
  groups: ArchiveCardGroup[];
  groupMode: ArchiveFilters["group"];
  /** 当前已挂载的分组数；每批新分组挂载后重新绑定 IntersectionObserver。 */
  renderedGroupCount?: number;
  /** 分批渲染模式下，点击更早年份前先通知外层展开到包含该分组。 */
  onEnsureGroupVisible?: (groupKey: string) => void;
}

/** 滚轮每档视觉行距（px）与中心上下可见格数（共 9 格）。 */
const ITEM_HEIGHT = 30;
const VISIBLE_RADIUS = 4;
const WHEEL_VIEWPORT_HEIGHT = ITEM_HEIGHT * (VISIBLE_RADIUS * 2 + 1);
const PEEK_STEP = 4;

function buildJumpItems(
  groups: ArchiveCardGroup[],
  groupMode: ArchiveFilters["group"],
): JumpItem[] {
  if (groupMode === "rating") {
    return groups.map((group) => {
      const domId = archiveGroupDomId(group.key);
      const label =
        group.label === "未评分" ? "未评" : group.label.replace(/^★\s*/, "");
      return {
        id: group.key,
        label,
        targetIds: [domId],
        firstTargetId: domId,
        firstGroupKey: group.key,
      };
    });
  }

  // 季度模式按年份折叠：避免几十个季度塞满侧边栏，按年定位更清爽。
  const byYear = new Map<string, JumpItem>();
  for (const group of groups) {
    const match = group.key.match(/^(\d{4})/);
    const year = match ? match[1] : "其他";
    const domId = archiveGroupDomId(group.key);
    const existing = byYear.get(year);
    if (existing) {
      existing.targetIds.push(domId);
    } else {
      byYear.set(year, {
        id: year,
        label: year,
        targetIds: [domId],
        firstTargetId: domId,
        firstGroupKey: group.key,
      });
    }
  }
  return Array.from(byYear.values());
}

/**
 * 焦点虚化点击导航：
 * - 当前项居中放大高亮，上下项按距离逐级缩小、淡出并柔和虚化；
 * - 无原生滚动条，不做拖拽或滚轮拦截，避免误触过灵敏；
 * - 仅点击年份/评分项时平滑跳转主页面，上下箭头用于翻看更远项而不牵动页面。
 */
export default function ArchiveJumpNav({
  groups,
  groupMode,
  renderedGroupCount,
  onEnsureGroupVisible,
}: ArchiveJumpNavProps) {
  const items = useMemo(
    () => buildJumpItems(groups, groupMode),
    [groups, groupMode],
  );
  // activeId 反映页面当前所在分组；viewCenterId 允许用上下箭头翻看更远年份而不拖动页面。
  const [activeId, setActiveId] = useState<string>("");
  const [viewCenterId, setViewCenterId] = useState<string | null>(null);
  const lockObserverUntilRef = useRef(0);
  const pendingScrollTargetRef = useRef<string | null>(null);

  const activeIndex = useMemo(() => {
    if (items.length === 0) return 0;
    const found = items.findIndex((item) => item.id === activeId);
    return found >= 0 ? found : 0;
  }, [activeId, items]);

  const centerIndex = useMemo(() => {
    if (items.length === 0) return 0;
    if (viewCenterId) {
      const found = items.findIndex((item) => item.id === viewCenterId);
      if (found >= 0) return found;
    }
    return activeIndex;
  }, [activeIndex, items, viewCenterId]);

  const performScrollToId = useCallback((domId: string): boolean => {
    const target = document.getElementById(domId);
    if (!target) return false;

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const top = target.getBoundingClientRect().top + window.scrollY - 78;
    window.scrollTo({
      top: Math.max(0, top),
      behavior: reduceMotion ? "auto" : "smooth",
    });
    return true;
  }, []);

  const jumpToIndex = useCallback(
    (index: number) => {
      const clamped = Math.min(Math.max(index, 0), items.length - 1);
      const item = items[clamped];
      if (!item) return;

      setActiveId(item.id);
      setViewCenterId(null);
      lockObserverUntilRef.current = Date.now() + 800;

      if (performScrollToId(item.firstTargetId)) {
        pendingScrollTargetRef.current = null;
        return;
      }

      // 目标分组尚未挂载进 DOM：先通知外层展开到包含该分组，下一帧再滚过去。
      if (onEnsureGroupVisible) {
        pendingScrollTargetRef.current = item.firstTargetId;
        onEnsureGroupVisible(item.firstGroupKey);
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            if (pendingScrollTargetRef.current === item.firstTargetId) {
              performScrollToId(item.firstTargetId);
              pendingScrollTargetRef.current = null;
            }
          });
        });
      }
    },
    [items, onEnsureGroupVisible, performScrollToId],
  );

  // 页面自然滚动时同步中心项
  useEffect(() => {
    if (items.length < 3 || typeof IntersectionObserver === "undefined") {
      return;
    }

    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        if (Date.now() < lockObserverUntilRef.current) return;
        const current = items.find((item) =>
          item.targetIds.some((domId) => visible.has(domId)),
        );
        if (current) {
          setActiveId(current.id);
          setViewCenterId(null);
        }
      },
      { rootMargin: "-12% 0px -68% 0px", threshold: 0 },
    );

    for (const item of items) {
      for (const domId of item.targetIds) {
        const element = document.getElementById(domId);
        if (element) observer.observe(element);
      }
    }

    return () => observer.disconnect();
  }, [items, renderedGroupCount]);

  if (items.length < 3) return null;

  const canPeekPrev = centerIndex > 0;
  const canPeekNext = centerIndex < items.length - 1;

  function peekBy(delta: number) {
    const next = Math.min(Math.max(centerIndex + delta, 0), items.length - 1);
    const nextItem = items[next];
    if (nextItem) setViewCenterId(nextItem.id);
  }

  return (
    <nav
      aria-label={groupMode === "rating" ? "评分快速跳转" : "年份快速跳转"}
      className="fixed right-3 top-1/2 z-30 hidden -translate-y-1/2 select-none flex-col items-center rounded-[1.6rem] border border-white/85 bg-white/76 px-1.5 py-2 shadow-[var(--shadow-md),inset_0_1px_0_rgba(255,255,255,0.95)] min-[1400px]:flex"
    >
      <span className="mb-0.5 text-[9px] font-extrabold tracking-[0.18em] text-[var(--ink-subtle)]">
        {groupMode === "rating" ? "评分" : "年份"}
      </span>

      <button
        aria-label={groupMode === "rating" ? "查看更高评分" : "查看更近项"}
        className="ui-focus grid h-6 w-10 place-items-center rounded-full text-[var(--ink-muted)] transition hover:bg-white/90 hover:text-[var(--accent-strong)] disabled:opacity-30"
        disabled={!canPeekPrev}
        onClick={() => peekBy(-PEEK_STEP)}
        type="button"
      >
        <svg
          aria-hidden="true"
          className="h-3 w-3"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.4}
          viewBox="0 0 24 24"
        >
          <path d="m18 15-6-6-6 6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      <div
        className="relative w-[60px] overflow-hidden"
        style={{
          height: `${WHEEL_VIEWPORT_HEIGHT}px`,
          maskImage:
            "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.48) 12%, black 30%, black 70%, rgba(0,0,0,0.48) 88%, transparent 100%)",
          WebkitMaskImage:
            "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.48) 12%, black 30%, black 70%, rgba(0,0,0,0.48) 88%, transparent 100%)",
        }}
      >
        {/* 居中放大焦点的柔粉透镜槽 */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0.5 top-1/2 h-[32px] -translate-y-1/2 rounded-xl border border-[rgba(219,79,135,0.3)] bg-[var(--accent-soft)]/88 shadow-[0_2px_10px_rgba(219,79,135,0.14),inset_0_1px_0_rgba(255,255,255,0.85)]"
        />

        {items.map((item, index) => {
          const offset = index - centerIndex;
          const absDist = Math.abs(offset);
          if (absDist > VISIBLE_RADIUS + 1) return null;

          const isCentered = offset === 0;
          const isCurrentPage = index === activeIndex;
          const scale = isCentered
            ? 1.14
            : Math.max(0.74, 1.0 - absDist * 0.08);
          const opacity = Math.max(0, 1 - absDist * 0.22);
          const blurPx = isCentered ? 0 : Math.min(1.9, absDist * 0.45);
          const translateY = offset * ITEM_HEIGHT;

          return (
            <button
              aria-current={isCurrentPage ? "location" : undefined}
              className={`ui-focus absolute left-0 right-0 top-1/2 flex h-[30px] items-center justify-center rounded-xl text-[12px] tabular-nums transition-[transform,opacity,filter,color] duration-200 ease-out ${
                isCentered || isCurrentPage
                  ? "font-extrabold text-[var(--accent-strong)]"
                  : "font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
              }`}
              key={item.id}
              onClick={() => jumpToIndex(index)}
              style={{
                opacity,
                filter: blurPx > 0.05 ? `blur(${blurPx.toFixed(2)}px)` : "none",
                transform: `translate3d(0, calc(-50% + ${translateY}px), 0) scale(${scale.toFixed(3)})`,
                pointerEvents: absDist > VISIBLE_RADIUS ? "none" : "auto",
              }}
              type="button"
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <button
        aria-label={groupMode === "rating" ? "查看更低评分" : "查看更早项"}
        className="ui-focus grid h-6 w-10 place-items-center rounded-full text-[var(--ink-muted)] transition hover:bg-white/90 hover:text-[var(--accent-strong)] disabled:opacity-30"
        disabled={!canPeekNext}
        onClick={() => peekBy(PEEK_STEP)}
        type="button"
      >
        <svg
          aria-hidden="true"
          className="h-3 w-3"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.4}
          viewBox="0 0 24 24"
        >
          <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </nav>
  );
}
