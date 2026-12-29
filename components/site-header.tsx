"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  countActiveArchiveFilters,
  parseArchiveFilters,
} from "@/lib/archive/filter";

function ActiveFilterBadge() {
  const searchParams = useSearchParams();
  const activeFilterCount = countActiveArchiveFilters(
    parseArchiveFilters(new URLSearchParams(searchParams.toString())),
  );

  if (activeFilterCount === 0) return null;

  return (
    <span
      aria-label={`${activeFilterCount} 个筛选条件生效中`}
      className="ui-chip ui-chip-active hidden min-h-8 px-3 text-xs font-bold sm:inline-flex"
    >
      筛选中 {activeFilterCount}
    </span>
  );
}

export default function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-white/80 bg-white/90 shadow-[0_6px_24px_rgba(48,37,74,0.06)]">
      <div className="relative mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:h-15 sm:px-6">
        <Link
          aria-label="追番记录首页"
          className="ui-focus group relative inline-flex min-h-11 items-center gap-2.5 rounded-full pr-2 text-base font-bold tracking-tight text-[var(--ink)] sm:text-[17px]"
          href="/"
        >
          <span
            aria-hidden="true"
            className="grid h-8 w-8 place-items-center rounded-xl border border-white/90 bg-gradient-to-br from-[#fce7f0] via-white to-[#e6f4fd] text-sm text-[var(--accent-strong)] shadow-[0_4px_12px_rgba(189,47,108,0.14)] transition duration-200 group-hover:rotate-12 group-hover:scale-105"
          >
            ✦
          </span>
          <span className="bg-gradient-to-r from-[var(--accent-strong)] via-[#7b4eb2] to-[var(--info)] bg-clip-text text-transparent">
            追番记录
          </span>
        </Link>

        <nav
          aria-label="主导航"
          className="relative flex items-center gap-1.5 sm:gap-2"
        >
          <Link
            className="ui-focus hidden min-h-11 items-center rounded-full px-3.5 text-sm font-semibold text-[var(--ink-muted)] transition hover:bg-[var(--accent-soft)]/70 hover:text-[var(--accent-strong)] sm:inline-flex"
            href="/"
          >
            首页
          </Link>
          <Suspense fallback={null}>
            <ActiveFilterBadge />
          </Suspense>
          <Link
            aria-label="管理后台"
            className="ui-button ui-button-secondary min-h-10 px-3 text-xs sm:min-h-10 sm:px-3.5 sm:text-sm"
            href="/admin"
          >
            <svg
              aria-hidden="true"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              viewBox="0 0 24 24"
            >
              <path
                d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="hidden sm:inline">管理</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
