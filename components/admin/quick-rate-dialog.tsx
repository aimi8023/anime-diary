"use client";

import { useEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { createPortal } from "react-dom";
import type { Anime } from "@/lib/types";
import { ARCHIVE_MARKS, normalizeMarks } from "@/lib/anime/marks";
import { isWatchingStatus } from "@/lib/anime/status";
import InlineFeedback from "@/components/feedback/inline-feedback";
import StarRating from "@/components/star-rating";
import { useFocusTrap } from "@/components/use-focus-trap";
import { readApiError } from "@/lib/http/client";

interface QuickRateDialogProps {
  anime: Anime | null;
  /** 同一作品集下的其他条目；标记会按作品整体保存到它们身上。 */
  siblings?: Anime[];
  onClose: () => void;
  onSaved: () => void;
}

export default function QuickRateDialog({
  anime,
  siblings = [],
  onClose,
  onSaved,
}: QuickRateDialogProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [rating, setRating] = useState(anime?.rating ?? 0);
  const [comment, setComment] = useState(anime?.comment ?? "");
  const isWork = (anime?.series?.trim() ?? "").length > 0;
  // 标记初始值取整部作品的并集：同作品任意一条打过就算打过。
  const [marks, setMarks] = useState<string[]>(
    () =>
      normalizeMarks(
        [anime, ...siblings].flatMap((item) => item?.marks ?? []),
      ),
  );
  // 未评分时这是“补评分”，已评分时主要用于快速补标记与感想；
  // 正在追时默认引导“追完了”并毕业为已看完，也可取消勾选仅更新随感/标记。
  const isWatching = isWatchingStatus(anime?.status);
  const [markAsWatched, setMarkAsWatched] = useState(true);
  const needsRating = (anime?.rating ?? 0) === 0;
  const requiresScore = !isWatching || markAsWatched;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isOpen = Boolean(anime);
  useFocusTrap(panelRef, isOpen);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocusRef.current?.focus();
    };
  }, [isOpen, onClose]);

  async function save() {
    if (!anime || (requiresScore && rating <= 0) || saving) return;
    setSaving(true);
    setError("");
    const nextMarks = normalizeMarks(marks);
    const payload = isWatching
      ? {
          rating,
          comment: comment.trim(),
          marks: nextMarks,
          status: markAsWatched ? ("watched" as const) : ("watching" as const),
        }
      : {
          rating,
          comment: comment.trim(),
          marks: nextMarks,
        };
    try {
      // 当前条目保存评分、感想与标记；若归属作品集，服务端会在同一次原子提交里
      // 自动同步同作品其余条目的标记，只生成一份快照且避免并发冲突。
      const response = await fetch(`/api/anime/${anime.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        throw new Error(await readApiError(response, "保存失败"));
      }

      onSaved();
      onClose();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  function closeFromBackdrop(event: MouseEvent<HTMLDivElement>) {
    if (event.target === event.currentTarget) onClose();
  }

  if (!anime || typeof document === "undefined") return null;

  return createPortal(
    <div
      aria-labelledby="quick-rate-title"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#211d35]/45 p-4 backdrop-blur-sm"
      onClick={closeFromBackdrop}
      role="dialog"
    >
      <div
        className="ui-panel-strong w-full max-w-md p-6"
        ref={panelRef}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="ui-kicker">
              {isWatching
                ? "FINISH WATCHING"
                : needsRating
                  ? "QUICK RATE"
                  : "QUICK MARK"}
            </p>
            <h2
              className="mt-1 truncate text-lg font-black text-[var(--ink)]"
              id="quick-rate-title"
              title={anime.title}
            >
              {isWatching ? "追完了" : needsRating ? "补评分" : "打标记"}《
              {anime.title}》
            </h2>
          </div>
          <button
            aria-label="关闭补评分"
            className="ui-icon-button border border-white/80 bg-white/90 text-xl font-normal text-[var(--ink-muted)] shadow-sm"
            onClick={onClose}
            ref={closeButtonRef}
            type="button"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>

        {isWatching && (
          <label className="mt-4 flex cursor-pointer items-center gap-2.5 rounded-2xl border border-[rgba(46,121,173,0.26)] bg-[var(--info-soft)]/75 px-3.5 py-2.5 text-xs font-bold text-[var(--ink)]">
            <input
              checked={markAsWatched}
              className="h-4 w-4 accent-[var(--accent)]"
              onChange={(event) => setMarkAsWatched(event.target.checked)}
              type="checkbox"
            />
            <span>
              标记为已看完（保存后从「正在追」归入正式档案）
            </span>
          </label>
        )}

        <fieldset className="mt-5">
          <legend className="mb-2 text-xs font-bold text-[var(--ink-muted)]">
            标记（可选，可多选）
          </legend>
          <div className="flex flex-wrap gap-2">            {ARCHIVE_MARKS.map((mark) => {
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
                    onChange={() =>
                      setMarks((current) =>
                        current.includes(mark.id)
                          ? current.filter((item) => item !== mark.id)
                          : [...current, mark.id],
                      )
                    }
                    type="checkbox"
                  />
                  {mark.label}
                </label>
              );
            })}
          </div>
          {isWork && siblings.length > 0 && (
            <p className="mt-2 text-[11px] text-[var(--ink-subtle)]">
              标记按整部作品保存：会同步到同作品的另外 {siblings.length}{" "}
              个条目，评分与感想只改本条。
            </p>
          )}
        </fieldset>

        <div className="mt-4">
          <p className="mb-2 text-xs font-bold text-[var(--ink-muted)]">
            个人评分
          </p>
          <StarRating
            interactive
            onChange={setRating}
            rating={rating}
            size="md"
          />
          {rating === 0 && (
            <p className="mt-2 text-xs text-[var(--ink-subtle)]">
              {requiresScore
                ? "点击星星打分（1–10），不打分无法保存。"
                : "保持正在追状态时可暂不打分，随时补写随追感想。"}
            </p>
          )}
        </div>

        <div className="mt-4">
          <label
            className="mb-2 block text-xs font-bold text-[var(--ink-muted)]"
            htmlFor="quick-rate-comment"
          >
            感想（可选）
          </label>
          <textarea
            className="ui-field min-h-24 w-full px-3 py-2 text-sm"
            id="quick-rate-comment"
            onChange={(event) => setComment(event.target.value)}
            placeholder={
              isWatching && !markAsWatched
                ? "写一句随追感受"
                : "一句话记录看完的感受"
            }
            value={comment}
          />
        </div>

        {error && (
          <div className="mt-3">
            <InlineFeedback tone="error">{error}</InlineFeedback>
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            className="ui-button ui-button-secondary"
            onClick={onClose}
            type="button"
          >
            取消
          </button>
          <button
            className="ui-button ui-button-primary"
            disabled={(requiresScore && rating <= 0) || saving}
            onClick={() => void save()}
            type="button"
          >
            {saving
              ? "保存中..."
              : isWatching
                ? markAsWatched
                  ? "标记看完并保存"
                  : "保存追番记录"
                : "保存"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
