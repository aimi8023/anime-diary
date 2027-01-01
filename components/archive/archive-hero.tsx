import type { ArchiveStats } from "@/lib/archive/types";
import RunningTimer from "@/components/running-timer";

interface ArchiveHeroProps {
  stats: ArchiveStats;
}

/**
 * 首页身份条：一行交代“这是什么、有多少内容、跑了多久”，
 * 把首屏垂直空间留给海报网格。
 */
export default function ArchiveHero({ stats }: ArchiveHeroProps) {
  const yearRange =
    stats.earliestYear && stats.latestYear
      ? stats.earliestYear === stats.latestYear
        ? stats.latestYear
        : `${stats.earliestYear}—${stats.latestYear}`
      : "等待记录";

  return (
    <section className="ui-panel mb-4 flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5 px-4 py-3 sm:px-5 sm:py-3.5">
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
        <span
          aria-hidden="true"
          className="h-6 w-1 rounded-full bg-gradient-to-b from-[var(--accent)] via-[#8b5cc4] to-[var(--info)]"
        />
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h1 className="text-lg font-extrabold tracking-tight text-[var(--ink)] sm:text-xl">
            追番档案
          </h1>
          <p className="flex flex-wrap items-center gap-x-2 text-xs font-medium tabular-nums text-[var(--ink-muted)] sm:text-sm">
            <span className="font-bold text-[var(--ink)]">
              {stats.total} 部
            </span>
            <span aria-hidden="true" className="text-[var(--ink-subtle)]/70">
              ·
            </span>
            {yearRange}
            <span aria-hidden="true" className="text-[var(--ink-subtle)]/70">
              ·
            </span>
            {stats.seasonCount} 个季度
            {stats.watchingCount > 0 && (
              <a
                className="ui-focus ml-1 inline-flex items-center gap-1.5 rounded-full border border-[rgba(46,121,173,0.3)] bg-[var(--info-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--info)] transition hover:bg-white"
                href="#watching-showcase"
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[var(--info)]"
                />
                正在追 {stats.watchingCount}
              </a>
            )}
          </p>
        </div>
      </div>
      <RunningTimer />
    </section>
  );
}
