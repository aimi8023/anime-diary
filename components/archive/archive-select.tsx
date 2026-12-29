"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";

export interface ArchiveSelectOption {
  value: string;
  label: string;
}

interface ArchiveSelectProps {
  id: string;
  labelId?: string;
  value: string;
  options: ArchiveSelectOption[];
  onChange: (value: string) => void;
  align?: "left" | "right";
  minWidthClass?: string;
}

/**
 * 水光风格自定义下拉选择器：
 * - 统一 Windows / macOS / 各类 WebView 的圆角胶囊与弹出菜单质感；
 * - 完整实现 WAI-ARIA listbox 键盘交互（上下键、Home/End、Enter、Escape）。
 */
export default function ArchiveSelect({
  id,
  labelId,
  value,
  options,
  onChange,
  align = "right",
  minWidthClass = "min-w-[84px]",
}: ArchiveSelectProps) {
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listboxId = useId();
  const valueId = useId();

  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const selectedOption = options[selectedIndex] ?? options[0];
  const isFiltered = value !== "";

  // 点击外部或页面失焦时关闭菜单
  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      if (rootRef.current?.contains(event.target as Node)) return;
      setOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  // 展开时滚动高亮项进入可见区域
  useEffect(() => {
    if (!open) return;
    const targetIndex =
      highlightedIndex >= 0 ? highlightedIndex : selectedIndex;
    const optionEl = listRef.current?.children[targetIndex] as
      | HTMLElement
      | undefined;
    if (optionEl && typeof optionEl.scrollIntoView === "function") {
      optionEl.scrollIntoView({ block: "nearest" });
    }
  }, [highlightedIndex, open, selectedIndex]);

  function openMenu(initialIndex = selectedIndex) {
    setHighlightedIndex(initialIndex);
    setOpen(true);
  }

  function selectByIndex(index: number) {
    const picked = options[index];
    if (!picked) return;
    onChange(picked.value);
    setOpen(false);
    buttonRef.current?.focus();
  }

  function handleTriggerKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) {
        openMenu(selectedIndex);
      } else {
        setHighlightedIndex((current) =>
          Math.min(options.length - 1, (current < 0 ? selectedIndex : current) + 1),
        );
      }
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        openMenu(selectedIndex);
      } else {
        setHighlightedIndex((current) =>
          Math.max(0, (current < 0 ? selectedIndex : current) - 1),
        );
      }
      return;
    }

    if (event.key === "Home" && open) {
      event.preventDefault();
      setHighlightedIndex(0);
      return;
    }

    if (event.key === "End" && open) {
      event.preventDefault();
      setHighlightedIndex(options.length - 1);
      return;
    }

    if ((event.key === "Enter" || event.key === " ") && open) {
      event.preventDefault();
      selectByIndex(highlightedIndex >= 0 ? highlightedIndex : selectedIndex);
    }
  }

  const activeHighlight =
    highlightedIndex >= 0 ? highlightedIndex : selectedIndex;

  return (
    <div className="relative" ref={rootRef}>
      <button
        aria-controls={open ? listboxId : undefined}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-labelledby={labelId ? `${labelId} ${valueId}` : undefined}
        className={`ui-focus inline-flex h-10 ${minWidthClass} items-center justify-between gap-2 whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold transition-all sm:text-sm ${
          isFiltered
            ? "border-[rgba(219,79,135,0.4)] bg-[var(--accent-soft)]/85 text-[var(--accent-strong)] shadow-[0_2px_10px_rgba(219,79,135,0.12)]"
            : open
              ? "border-[rgba(219,79,135,0.55)] bg-white text-[var(--ink)] shadow-[0_0_0_4px_rgba(219,79,135,0.1)]"
              : "border-[rgba(91,83,112,0.16)] bg-white/85 text-[var(--ink)] shadow-[inset_0_1px_0_rgba(255,255,255,0.92)] hover:border-[rgba(91,83,112,0.3)] hover:bg-white"
        }`}
        id={id}
        onClick={() => (open ? setOpen(false) : openMenu(selectedIndex))}
        onKeyDown={handleTriggerKeyDown}
        ref={buttonRef}
        role="combobox"
        type="button"
      >
        <span id={valueId}>{selectedOption?.label ?? ""}</span>
        <svg
          aria-hidden="true"
          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
            open ? "rotate-180 text-[var(--accent-strong)]" : "opacity-60"
          }`}
          fill="none"
          stroke="currentColor"
          strokeWidth={2.2}
          viewBox="0 0 24 24"
        >
          <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <ul
          aria-labelledby={labelId}
          className={`absolute top-full z-40 mt-1.5 max-h-64 min-w-[136px] overflow-y-auto rounded-2xl border border-white/95 bg-[rgba(255,255,255,0.97)] p-1.5 shadow-[var(--shadow-md),inset_0_1px_0_rgba(255,255,255,1)] ${
            align === "right" ? "right-0" : "left-0"
          }`}
          id={listboxId}
          ref={listRef}
          role="listbox"
        >
          {options.map((option, index) => {
            const selected = option.value === value;
            const highlighted = index === activeHighlight;
            return (
              <li
                aria-selected={selected}
                className={`flex cursor-pointer items-center justify-between gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold transition-colors sm:text-[13px] ${
                  selected
                    ? "bg-[var(--accent-soft)] text-[var(--accent-strong)]"
                    : highlighted
                      ? "bg-[rgba(246,243,251,0.95)] text-[var(--ink)]"
                      : "text-[var(--ink-muted)] hover:bg-[rgba(246,243,251,0.85)] hover:text-[var(--ink)]"
                }`}
                key={option.value || "__all__"}
                onClick={() => selectByIndex(index)}
                onMouseEnter={() => setHighlightedIndex(index)}
                role="option"
              >
                <span>{option.label}</span>
                {selected && (
                  <svg
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 text-[var(--accent-strong)]"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2.5}
                    viewBox="0 0 24 24"
                  >
                    <path
                      d="M5 13l4 4L19 7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
