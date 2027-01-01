"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import type { Anime, AnimeInput } from "@/lib/types";
import type { BangumiPrefill } from "@/lib/bangumi/types";
import AnimeList from "@/components/anime-list";
import AnimeForm from "@/components/anime-form";
import BangumiSearch from "@/components/bangumi-search";
import BackupManager from "@/components/backup-manager";
import QuickRateDialog from "@/components/admin/quick-rate-dialog";
import SeasonBatchAdd from "@/components/admin/season-batch-add";
import AdminSectionNav, {
  type AdminSection,
} from "@/components/admin/admin-section-nav";
import ConfirmDialog from "@/components/confirm-dialog";
import InlineFeedback from "@/components/feedback/inline-feedback";
import {
  ARCHIVE_FORMATS,
  resolveAnimeFormat,
  type AnimeFormat,
} from "@/lib/anime/format";
import { ARCHIVE_MARKS } from "@/lib/anime/marks";
import { isWatchingStatus } from "@/lib/anime/status";
import { getMarkTone } from "@/components/archive/visual-tone";
import { readApiError } from "@/lib/http/client";

type EntryMode = "bangumi" | "manual" | "season";

async function loadAnimeList(): Promise<Anime[]> {
  const response = await fetch("/api/anime");
  if (!response.ok) {
    throw new Error(
      await readApiError(response, "读取记录失败"),
    );
  }
  return response.json();
}

export default function AdminPage() {
  const router = useRouter();
  const [animeList, setAnimeList] = useState<Anime[]>([]);
  const [editing, setEditing] = useState<Anime | null>(null);
  const [section, setSection] = useState<AdminSection>("records");
  const [deleting, setDeleting] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Anime | null>(null);
  const [formDirty, setFormDirty] = useState(false);
  const [pendingDiscard, setPendingDiscard] = useState<(() => void) | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [entryMode, setEntryMode] = useState<EntryMode>("bangumi");
  const [prefill, setPrefill] = useState<BangumiPrefill | null>(null);
  const [operationError, setOperationError] = useState("");
  const [showWatchingOnly, setShowWatchingOnly] = useState(false);
  const [showUnratedOnly, setShowUnratedOnly] = useState(false);
  const [showNoCommentOnly, setShowNoCommentOnly] = useState(false);
  const [filterYear, setFilterYear] = useState("");
  const [filterFormat, setFilterFormat] = useState<"" | AnimeFormat>("");
  const [filterMark, setFilterMark] = useState("");
  const [quickRating, setQuickRating] = useState<Anime | null>(null);

  const fetchList = useCallback(async () => {
    try {
      const data = await loadAnimeList();
      setOperationError("");
      setAnimeList(data);
    } catch (err) {
      setOperationError(
        err instanceof Error ? err.message : "读取记录失败",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // 初始加载复用 fetchList；setState 均发生在 await 之后，
    // 不存在同步级联渲染。
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchList();
  }, [fetchList]);

  // 组合筛选：关键词（标题/原名/作品集/感想）+ 正在追 + 未评分 + 无感想 + 年份 + 类型 + 标记。
  const filteredList = animeList.filter((anime) => {
    if (showWatchingOnly && !isWatchingStatus(anime.status)) return false;
    if (showUnratedOnly && anime.rating !== 0) return false;
    if (showNoCommentOnly && anime.comment.trim().length > 0) return false;
    if (filterYear && !anime.season.startsWith(filterYear)) return false;
    if (filterFormat && resolveAnimeFormat(anime.format) !== filterFormat) {
      return false;
    }
    if (filterMark && !(anime.marks ?? []).includes(filterMark)) return false;
    const query = searchQuery.trim().toLowerCase();
    if (!query) return true;
    return [
      anime.title,
      anime.originalTitle ?? "",
      anime.series ?? "",
      anime.comment,
    ].some((field) => field.toLowerCase().includes(query));
  });

  // 作品集候选项：让新增分季时能直接选中已有作品集。
  const knownSeries = [
    ...new Set(
      animeList
        .map((anime) => anime.series?.trim())
        .filter((name): name is string => Boolean(name)),
    ),
  ].sort((a, b) => a.localeCompare(b, "zh-CN"));
  const availableYears = [
    ...new Set(
      animeList
        .map((anime) => anime.season.match(/^(\d{4})/)?.[1])
        .filter((year): year is string => Boolean(year)),
    ),
  ].sort((a, b) => Number(b) - Number(a));
  const watchingCount = animeList.filter((anime) =>
    isWatchingStatus(anime.status),
  ).length;
  const unratedCount = animeList.filter((anime) => anime.rating === 0).length;
  const noCommentCount = animeList.filter(
    (anime) => anime.comment.trim().length === 0,
  ).length;
  const hasRecordFilters = Boolean(
    searchQuery.trim() ||
      showWatchingOnly ||
      showUnratedOnly ||
      showNoCommentOnly ||
      filterYear ||
      filterFormat ||
      filterMark,
  );

  const resetRecordFilters = () => {
    setSearchQuery("");
    setShowWatchingOnly(false);
    setShowUnratedOnly(false);
    setShowNoCommentOnly(false);
    setFilterYear("");
    setFilterFormat("");
    setFilterMark("");
  };

  const handleSave = async (data: AnimeInput) => {
    const res = await fetch(
      editing ? `/api/anime/${editing.id}` : "/api/anime",
      {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      },
    );
    if (!res.ok) {
      const details = await res
        .clone()
        .json()
        .catch(() => null) as { existingId?: string } | null;
      if (res.status === 409 && details?.existingId) {
        const existing = animeList.find(
          (anime) => anime.id === details.existingId,
        );
        if (existing) {
          setEditing(existing);
          setPrefill(null);
          setEntryMode("manual");
          setSection("entry");
        }
      }
      throw new Error(
        await readApiError(res, editing ? "更新失败" : "添加失败"),
      );
    }
    // 同作品标记同步已由服务端存储层在同一次原子写入中完成，不再循环发 PUT。
    setEditing(null);
    setPrefill(null);
    setEntryMode("bangumi");
    setFormDirty(false);
    setSection("records");
    fetchList();
  };

  const handleDelete = (id: string) => {
    const anime = animeList.find((item) => item.id === id);
    if (!anime) return;
    setOperationError("");
    setPendingDelete(anime);
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const id = pendingDelete.id;
    setDeleting(id);
    try {
      const res = await fetch(`/api/anime/${id}`, { method: "DELETE" });
      if (!res.ok) {
        throw new Error(await readApiError(res, "删除失败"));
      }
      setPendingDelete(null);
      fetchList();
    } catch (err) {
      setOperationError(
        err instanceof Error ? err.message : "删除失败",
      );
    } finally {
      setDeleting(null);
    }
  };

  const resetEntryAndGo = (nextSection: AdminSection) => {
    setEditing(null);
    setPrefill(null);
    setEntryMode("bangumi");
    setSection(nextSection);
  };

  // 表单有未保存修改时，先经确认再执行目标跳转。
  const requestDiscard = (action: () => void) => {
    if (formDirty) {
      setPendingDiscard(() => action);
      return;
    }
    action();
  };

  const handleCancel = () => requestDiscard(() => resetEntryAndGo("records"));

  const handleStartAdd = () => requestDiscard(() => resetEntryAndGo("entry"));

  const handleEdit = (anime: Anime) =>
    requestDiscard(() => {
      setEditing(anime);
      setPrefill(null);
      setEntryMode("manual");
      setSection("entry");
    });

  const handleEditExisting = (localAnimeId: string) => {
    const existing = animeList.find((anime) => anime.id === localAnimeId);
    if (existing) handleEdit(existing);
  };

  const handleLogout = async () => {
    await fetch("/api/auth", { method: "DELETE" });
    router.push("/");
  };

  const handleSectionChange = (nextSection: AdminSection) => {
    if (nextSection === "entry") {
      handleStartAdd();
      return;
    }
    requestDiscard(() => resetEntryAndGo(nextSection));
  };

  // 有未保存修改时，拦截关闭/刷新页面。
  useEffect(() => {
    if (!formDirty) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () =>
      window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [formDirty]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <header className="mb-8 flex items-start justify-between gap-4">
        <div>
          <p className="ui-kicker">ADMIN WORKSPACE</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-[var(--ink)] sm:text-4xl">
            追番管理后台
          </h1>
          <p className="mt-2 text-sm leading-6 text-[var(--ink-muted)]">
            维护记录、添加条目，并在需要时管理备份。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleLogout}
            className="ui-icon-button ui-button-secondary hover:border-red-200 hover:text-[var(--danger)]"
            title="退出登录"
            aria-label="退出登录"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9" />
            </svg>
          </button>
        </div>
      </header>

      <AdminSectionNav
        current={section}
        onChange={handleSectionChange}
        recordCount={animeList.length}
      />

      {section === "records" && (
        <section
          aria-labelledby="admin-tab-records"
          className="ui-panel-strong mt-6 p-4 sm:p-6"
          id="admin-panel-records"
          role="tabpanel"
        >
          <div className="mb-5 space-y-3 border-b border-[rgba(91,83,112,0.1)] pb-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="ui-kicker mb-1">LIBRARY</p>
                <h2 className="text-xl font-black text-[var(--ink)]">
                  记录管理
                </h2>
                <p className="mt-1 text-sm text-[var(--ink-muted)]">
                  {hasRecordFilters
                    ? `共 ${animeList.length} 条记录，当前匹配 ${filteredList.length} 条。`
                    : `共 ${animeList.length} 条记录，编辑或删除会自动创建快照。`}
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative min-w-0 sm:w-64">
                  <label className="sr-only" htmlFor="admin-record-search">
                    搜索记录
                  </label>
                  <input
                    className="ui-field min-h-11 w-full px-3 pr-10 text-sm"
                    id="admin-record-search"
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="搜索标题、作品集或感想..."
                    type="search"
                    value={searchQuery}
                  />
                  {searchQuery && (
                    <button
                      aria-label="清除记录搜索"
                      className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-[var(--ink-subtle)] hover:bg-white/70"
                      onClick={() => setSearchQuery("")}
                      type="button"
                    >
                      ×
                    </button>
                  )}
                </div>
                <button
                  className="ui-button ui-button-primary whitespace-nowrap rounded-xl"
                  onClick={handleStartAdd}
                  type="button"
                >
                  + 添加番剧
                </button>
              </div>
            </div>

            {animeList.length > 0 && (
              <div
                aria-label="记录筛选"
                className="flex flex-wrap items-center gap-2 pt-1"
              >
                <div className="flex items-center gap-1.5">
                  <label
                    className="text-xs font-bold text-[var(--ink-muted)]"
                    htmlFor="admin-year-filter"
                  >
                    年份
                  </label>
                  <select
                    className="ui-field h-9 min-h-9 rounded-full px-3 text-xs font-semibold"
                    id="admin-year-filter"
                    onChange={(event) => setFilterYear(event.target.value)}
                    value={filterYear}
                  >
                    <option value="">全部年份</option>
                    {availableYears.map((year) => (
                      <option key={year} value={year}>
                        {year} 年
                      </option>
                    ))}
                  </select>
                </div>

                <div
                  aria-label="按类型筛选"
                  className="flex gap-0.5 rounded-full border border-[rgba(91,83,112,0.12)] bg-white/75 p-0.5"
                  role="group"
                >
                  <button
                    aria-pressed={filterFormat === ""}
                    className={`min-h-8 rounded-full px-2.5 text-xs font-bold transition ${
                      filterFormat === ""
                        ? "bg-[var(--accent-soft)] text-[var(--accent-strong)]"
                        : "text-[var(--ink-muted)] hover:bg-white"
                    }`}
                    onClick={() => setFilterFormat("")}
                    type="button"
                  >
                    全部
                  </button>
                  {ARCHIVE_FORMATS.map((item) => {
                    const active = filterFormat === item.id;
                    return (
                      <button
                        aria-pressed={active}
                        className={`min-h-8 rounded-full px-2.5 text-xs font-bold transition ${
                          active
                            ? "bg-[var(--accent-soft)] text-[var(--accent-strong)]"
                            : "text-[var(--ink-muted)] hover:bg-white"
                        }`}
                        key={item.id}
                        onClick={() => setFilterFormat(item.id)}
                        type="button"
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  aria-pressed={showWatchingOnly}
                  className={`inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-bold transition ${
                    showWatchingOnly
                      ? "border-[rgba(46,121,173,0.42)] bg-[var(--info-soft)] text-[var(--info)] shadow-sm"
                      : "border-[rgba(91,83,112,0.13)] bg-white/75 text-[var(--ink-muted)] hover:bg-white hover:text-[var(--info)]"
                  }`}
                  onClick={() => setShowWatchingOnly((value) => !value)}
                  type="button"
                >
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-[var(--info)]"
                  />
                  只看正在追{watchingCount > 0 ? ` ${watchingCount}` : ""}
                </button>

                <button
                  aria-pressed={showUnratedOnly}
                  className={`ui-chip min-h-9 whitespace-nowrap px-3 text-xs font-bold ${
                    showUnratedOnly ? "ui-chip-active" : ""
                  }`}
                  onClick={() => setShowUnratedOnly((value) => !value)}
                  type="button"
                >
                  只看未评分{unratedCount > 0 ? ` ${unratedCount}` : ""}
                </button>

                <button
                  aria-pressed={showNoCommentOnly}
                  className={`ui-chip min-h-9 whitespace-nowrap px-3 text-xs font-bold ${
                    showNoCommentOnly ? "ui-chip-active" : ""
                  }`}
                  onClick={() => setShowNoCommentOnly((value) => !value)}
                  type="button"
                >
                  只看无感想{noCommentCount > 0 ? ` ${noCommentCount}` : ""}
                </button>

                <span
                  aria-hidden="true"
                  className="hidden h-4 w-px bg-[rgba(91,83,112,0.14)] sm:block"
                />

                <div
                  aria-label="按标记筛选"
                  className="flex flex-wrap items-center gap-1.5"
                  role="group"
                >
                  {ARCHIVE_MARKS.map((mark) => {
                    const active = filterMark === mark.id;
                    const tone = getMarkTone(mark.id);
                    return (
                      <button
                        aria-pressed={active}
                        className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition-all ${
                          active
                            ? tone.chipActive
                            : `border-[rgba(91,83,112,0.12)] bg-white/75 text-[var(--ink-muted)] hover:bg-white ${tone.chipHover}`
                        }`}
                        key={mark.id}
                        onClick={() =>
                          setFilterMark((current) =>
                            current === mark.id ? "" : mark.id,
                          )
                        }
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

                {hasRecordFilters && (
                  <button
                    className="ui-button ui-button-secondary ml-auto min-h-9 px-3 py-1.5 text-xs"
                    onClick={resetRecordFilters}
                    type="button"
                  >
                    重置筛选
                  </button>
                )}
              </div>
            )}
          </div>

          {operationError && (
            <InlineFeedback tone="error" className="mb-4">
              {operationError}
            </InlineFeedback>
          )}

          {loading ? (
            <div className="py-16 text-center text-sm font-medium text-[var(--ink-muted)]">
              正在读取记录…
            </div>
          ) : filteredList.length === 0 && hasRecordFilters ? (
            <div className="rounded-2xl border border-dashed border-[rgba(91,83,112,0.2)] bg-white/35 py-16 text-center">
              <p className="text-lg font-bold text-[var(--ink)]">
                未找到匹配的番剧
              </p>
              <p className="mt-2 text-sm text-[var(--ink-muted)]">
                可以放宽筛选条件，或换一个关键词试试
              </p>
              <button
                className="ui-button ui-button-secondary mt-4"
                onClick={resetRecordFilters}
                type="button"
              >
                清除筛选
              </button>
            </div>
          ) : (
            <AnimeList
              animeList={filteredList}
              deleting={deleting}
              onDelete={handleDelete}
              onEdit={handleEdit}
              onQuickRate={setQuickRating}
            />
          )}
        </section>
      )}

      {section === "entry" && (
        <section
          aria-labelledby="admin-tab-entry"
          className="mt-6"
          id="admin-panel-entry"
          role="tabpanel"
        >
          <div className="ui-panel-strong p-4 sm:p-6">
            <div className="mb-5 flex items-start justify-between gap-3">
              <div>
                <p className="ui-kicker mb-1">ENTRY</p>
                <h2 className="text-xl font-black text-[var(--ink)]">
                  {editing ? "编辑记录" : "添加记录"}
                </h2>
                <p className="mt-1 text-sm text-[var(--ink-muted)]">
                  {editing
                    ? `正在编辑《${editing.title}》`
                    : "支持按季度批量入库，或从 Bangumi 查找、手动填写。"}
                </p>
              </div>
              <button
                className="ui-button ui-button-secondary"
                onClick={handleCancel}
                type="button"
              >
                返回记录
              </button>
            </div>

          {editing ? (
            <AnimeForm
              key={editing.id}
              initial={editing}
              knownSeries={knownSeries}
              submitLabel="更新记录"
              onCancel={handleCancel}
              onDirtyChange={setFormDirty}
              onSave={handleSave}
            />
          ) : (
            <>
              {!prefill && (
                <div className="mb-5 grid grid-cols-1 gap-1.5 rounded-2xl border border-white/70 bg-white/38 p-1.5 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => setEntryMode("season")}
                    className={`min-h-11 rounded-xl text-sm font-bold transition-colors ${
                      entryMode === "season"
                        ? "bg-white text-[var(--accent-strong)] shadow-sm"
                        : "text-[var(--ink-muted)] hover:bg-white/45"
                    }`}
                  >
                    季度批量
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntryMode("bangumi")}
                    className={`min-h-11 rounded-xl text-sm font-bold transition-colors ${
                      entryMode === "bangumi"
                        ? "bg-white text-[var(--accent-strong)] shadow-sm"
                        : "text-[var(--ink-muted)] hover:bg-white/45"
                    }`}
                  >
                    从 Bangumi 搜索
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntryMode("manual")}
                    className={`min-h-11 rounded-xl text-sm font-bold transition-colors ${
                      entryMode === "manual"
                        ? "bg-white text-[var(--info)] shadow-sm"
                        : "text-[var(--ink-muted)] hover:bg-white/45"
                    }`}
                  >
                    手动填写
                  </button>
                </div>
              )}

              {entryMode === "season" && !prefill ? (
                <SeasonBatchAdd
                  onCreated={fetchList}
                  onGoToUnrated={() => {
                    setSection("records");
                    setShowWatchingOnly(false);
                    setShowUnratedOnly(true);
                  }}
                  onGoToWatching={() => {
                    setSection("records");
                    setShowUnratedOnly(false);
                    setShowWatchingOnly(true);
                  }}
                />
              ) : entryMode === "bangumi" && !prefill ? (
                <BangumiSearch
                  onSelect={setPrefill}
                  onEditExisting={handleEditExisting}
                  onUseManual={() => setEntryMode("manual")}
                />
              ) : (
                <>
                  {prefill && (
                    <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-blue-200/70 bg-[var(--info-soft)] px-4 py-3">
                      <div>
                        <p className="text-sm font-bold text-[var(--ink)]">
                          资料来自 Bangumi
                        </p>
                        <a
                          href={prefill.bangumiUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs font-medium text-[var(--info)] hover:underline"
                        >
                          查看原条目
                        </a>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPrefill(null);
                          setEntryMode("bangumi");
                        }}
                        className="ui-button min-h-9 px-3 text-xs text-[var(--ink-muted)] hover:bg-white/70 hover:text-[var(--accent-strong)]"
                      >
                        重新搜索
                      </button>
                    </div>
                  )}
                  <AnimeForm
                    key={prefill ? `bangumi-${prefill.bangumiId}` : "manual"}
                    initial={prefill}
                    knownSeries={knownSeries}
                    suggestedTags={prefill?.suggestedTags ?? []}
                    submitLabel="添加记录"
                    onCancel={handleCancel}
                    onDirtyChange={setFormDirty}
                    onSave={handleSave}
                  />
                </>
              )}
            </>
          )}
          </div>
        </section>
      )}

      {section === "backups" && (
        <section
          aria-labelledby="admin-tab-backups"
          className="mt-6"
          id="admin-panel-backups"
          role="tabpanel"
        >
          <BackupManager
            collapsible={false}
            currentCount={animeList.length}
            onDataChanged={fetchList}
          />
        </section>
      )}

      <ConfirmDialog
        busy={deleting === pendingDelete?.id}
        confirmLabel="确认删除"
        danger
        description="删除前会自动创建快照，之后可以在备份工作区恢复。该记录会立即从公开档案中消失。"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          void confirmDelete();
        }}
        open={pendingDelete !== null}
        title={`删除《${pendingDelete?.title ?? ""}》？`}
      />

      <ConfirmDialog
        confirmLabel="放弃修改"
        danger
        description="表单里有未保存的修改，离开后将无法恢复。"
        onCancel={() => setPendingDiscard(null)}
        onConfirm={() => {
          const action = pendingDiscard;
          setPendingDiscard(null);
          setFormDirty(false);
          action?.();
        }}
        open={pendingDiscard !== null}
        title="放弃未保存的修改？"
      />

      <QuickRateDialog
        anime={quickRating}
        key={quickRating?.id ?? "quick-rate-closed"}
        onClose={() => setQuickRating(null)}
        onSaved={fetchList}
        siblings={
          quickRating
            ? animeList.filter(
                (anime) =>
                  anime.id !== quickRating.id &&
                  (anime.series ?? "") === (quickRating.series ?? "") &&
                  (anime.series ?? "").length > 0,
              )
            : []
        }
      />
    </div>
  );
}
