// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ArchiveCardGroup } from "@/lib/archive/types";
import ArchiveJumpNav from "./archive-jump-nav";
import { archiveGroupDomId } from "./visual-tone";

const seasonGroups: ArchiveCardGroup[] = [
  { key: "2026秋", label: "2026年7月", records: [], works: [] },
  { key: "2025夏", label: "2025年4月", records: [], works: [] },
  { key: "2024春", label: "2024年1月", records: [], works: [] },
  { key: "2023冬", label: "2023年10月", records: [], works: [] },
  { key: "2022秋", label: "2022年7月", records: [], works: [] },
  { key: "2021夏", label: "2021年4月", records: [], works: [] },
];

describe("ArchiveJumpNav", () => {
  const scrollToSpy = vi.fn();

  beforeEach(() => {
    scrollToSpy.mockReset();
    vi.stubGlobal("scrollTo", scrollToSpy);
    for (const group of seasonGroups) {
      const section = document.createElement("section");
      section.id = archiveGroupDomId(group.key);
      document.body.appendChild(section);
    }
  });

  afterEach(() => {
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
  });

  it("highlights the centered year sharply and blurs neighboring years", () => {
    render(<ArchiveJumpNav groupMode="season" groups={seasonGroups} />);

    const y2026 = screen.getByRole("button", { name: "2026" });
    const y2025 = screen.getByRole("button", { name: "2025" });
    const y2024 = screen.getByRole("button", { name: "2024" });

    expect(y2026).toHaveAttribute("aria-current", "location");
    expect(y2026.style.filter).toBe("none");
    expect(y2025.style.filter).toMatch(/blur\(/);
    expect(Number(y2024.style.opacity)).toBeLessThan(Number(y2025.style.opacity));
  });

  it("does not hijack wheel events to scroll the page", () => {
    render(<ArchiveJumpNav groupMode="season" groups={seasonGroups} />);

    const nav = screen.getByRole("navigation", { name: "年份快速跳转" });
    fireEvent.wheel(nav, { deltaY: 120 });

    expect(scrollToSpy).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "2026" })).toHaveAttribute(
      "aria-current",
      "location",
    );
  });

  it("peeks further years with arrow buttons without scrolling, then jumps only on click", () => {
    render(<ArchiveJumpNav groupMode="season" groups={seasonGroups} />);

    fireEvent.click(screen.getByRole("button", { name: "查看更早项" }));
    expect(scrollToSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "2021" }));
    expect(screen.getByRole("button", { name: "2021" })).toHaveAttribute(
      "aria-current",
      "location",
    );
    expect(scrollToSpy).toHaveBeenCalledTimes(1);
  });
});
