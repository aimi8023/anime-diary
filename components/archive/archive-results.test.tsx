// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Anime } from "@/lib/types";
import type { ArchiveFilters } from "@/lib/archive/types";
import { DEFAULT_ARCHIVE_FILTERS } from "@/lib/archive/filter";
import ArchiveResults from "./archive-results";

const records: Anime[] = [
  {
    id: "anime-2024",
    title: "孤独摇滚！",
    season: "2024夏",
    cover: "",
    rating: 9,
    comment: "乐队成长",
    episodes: 12,
    tags: ["音乐", "日常"],
    createdAt: "2024-07-01T00:00:00.000Z",
  },
  {
    id: "anime-2025",
    title: "葬送的芙莉莲",
    season: "2025春",
    cover: "https://lain.bgm.tv/pic/cover/l/frieren.jpg",
    rating: 9.5,
    comment: "时间与记忆",
    episodes: 28,
    tags: ["奇幻", "治愈"],
    createdAt: "2025-01-01T00:00:00.000Z",
  },
];

function renderResults(
  overrides: {
    filters?: Partial<ArchiveFilters>;
    records?: Anime[];
    onSelect?: (anime: Anime) => void;
  } = {},
) {
  const onSelect = overrides.onSelect ?? vi.fn();
  const { container } = render(
    <ArchiveResults
      filters={{ ...DEFAULT_ARCHIVE_FILTERS, ...overrides.filters }}
      onClearFilters={vi.fn()}
      onSelect={onSelect}
      records={overrides.records ?? records}
      works={[]}
    />,
  );
  return { container, onSelect };
}

describe("ArchiveResults", () => {
  it("renders one poster grid per broadcast season", () => {
    const { container } = renderResults();

    expect(
      screen.getByRole("heading", { name: "2025年1月" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "2024年4月" }),
    ).toBeInTheDocument();
    // 网格直接铺开，不再渲染循环滚动行的重复副本。
    expect(screen.getByText("葬送的芙莉莲")).toBeInTheDocument();
    expect(screen.getByText("孤独摇滚！")).toBeInTheDocument();
    expect(container.querySelector("div.overflow-x-auto")).toBeNull();

    const grid = container.querySelector("div.grid");
    expect(grid).not.toBeNull();
    expect(grid?.querySelectorAll("article")).toHaveLength(1);
  });

  it("groups by rating buckets without season dividers", () => {
    renderResults({ filters: { group: "rating" } });

    expect(screen.getByRole("heading", { name: "★ 9.5" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "★ 9.0" })).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: /月$/ }),
    ).not.toBeInTheDocument();
    // 评分维度下卡片补充季度标签。
    expect(screen.getByText("2025年1月")).toBeInTheDocument();
    expect(screen.getByText("2024年4月")).toBeInTheDocument();
  });

  it("reverses group order in ascending direction", () => {
    renderResults({
      filters: { group: "season", direction: "asc" },
    });

    const headings = screen.getAllByRole("heading", { name: /月$/ });
    expect(headings.map((heading) => heading.textContent)).toEqual([
      "2024年4月",
      "2025年1月",
    ]);
  });

  it("opens detail dialogs from row cards", async () => {
    const user = userEvent.setup();
    const { onSelect } = renderResults();

    await user.click(
      screen.getByRole("button", { name: "查看《孤独摇滚！》详情" }),
    );
    expect(onSelect).toHaveBeenCalledWith(records[0]);
  });

  it("keeps legacy records with nullable tags renderable", () => {
    const legacyRecord = {
      ...records[0],
      tags: null,
    } as unknown as Anime;

    renderResults({ records: [records[1], legacyRecord] });

    expect(screen.getAllByText("孤独摇滚！").length).toBeGreaterThan(0);
  });

  it("shows at most two mark badges and folds the rest into +N", () => {
    const manyMarks: Anime = {
      ...records[0],
      title: "标记展示样本",
      marks: ["rewatch", "source", "sequel"],
    };

    renderResults({ records: [manyMarks] });

    expect(screen.getByText("多刷")).toBeInTheDocument();
    expect(screen.getByText("追原作")).toBeInTheDocument();
    // 第三个标记折叠成 +1，不逐个渲染。
    expect(screen.getByText("+1")).toBeInTheDocument();
    expect(screen.queryByText("等续作")).not.toBeInTheDocument();
  });

  it("keeps legacy records without marks renderable and unmarked", () => {
    const legacyRecord = { ...records[0] } as Anime;
    delete legacyRecord.marks;

    renderResults({ records: [legacyRecord] });

    expect(screen.getAllByText("孤独摇滚！").length).toBeGreaterThan(0);
    expect(screen.queryByText("未标记")).not.toBeInTheDocument();
  });

  it("renders a recoverable no-result state", async () => {
    const user = userEvent.setup();
    const onClearFilters = vi.fn();
    render(
      <ArchiveResults
        filters={DEFAULT_ARCHIVE_FILTERS}
        onClearFilters={onClearFilters}
        onSelect={vi.fn()}
        records={[]}
        works={[]}
      />,
    );

    expect(screen.getByText("没有匹配的记录")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "清除筛选" }));
    expect(onClearFilters).toHaveBeenCalledOnce();
  });

  it("renders only the initial batch of groups and marks later groups lazy", async () => {
    const user = userEvent.setup();
    const onLoadMore = vi.fn();
    const manyRecords: Anime[] = Array.from({ length: 8 }, (_, index) => ({
      ...records[1],
      id: `season-${index}`,
      title: `作品-${2026 - index}`,
      season: `${2026 - index}春`,
      cover: `https://img.zhanghome.qzz.io/covers/${index}.jpg`,
    }));

    const { container } = render(
      <ArchiveResults
        filters={DEFAULT_ARCHIVE_FILTERS}
        onClearFilters={vi.fn()}
        onLoadMore={onLoadMore}
        onSelect={vi.fn()}
        records={manyRecords}
        visibleGroupCount={6}
        works={[]}
      />,
    );

    // 仅挂载前 6 个分组，第 7、8 组暂未挂载。
    expect(screen.getByText("作品-2026")).toBeInTheDocument();
    expect(screen.getByText("作品-2021")).toBeInTheDocument();
    expect(screen.queryByText("作品-2020")).not.toBeInTheDocument();

    // 只有第一个分组的首排图片为 eager，后续分组全部为 lazy。
    const images = Array.from(container.querySelectorAll("img"));
    expect(images[0]).toHaveAttribute("loading", "eager");
    expect(images[1]).toHaveAttribute("loading", "lazy");

    await user.click(
      screen.getByRole("button", { name: /加载更多（还有 2 个分组/ }),
    );
    expect(onLoadMore).toHaveBeenCalledOnce();
  });
});
