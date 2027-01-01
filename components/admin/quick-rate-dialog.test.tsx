// @vitest-environment jsdom

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Anime } from "@/lib/types";
import QuickRateDialog from "./quick-rate-dialog";

const unrated: Anime = {
  id: "anime-1",
  title: "孤独摇滚！",
  season: "2024夏",
  cover: "",
  rating: 0,
  comment: "",
  episodes: 12,
  tags: [],
  createdAt: "2024-07-01T00:00:00.000Z",
};

describe("QuickRateDialog", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders nothing without a record", () => {
    render(
      <QuickRateDialog anime={null} onClose={vi.fn()} onSaved={vi.fn()} />,
    );
    expect(document.body.textContent).toBe("");
  });

  it("requires a star rating before saving", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn());

    render(
      <QuickRateDialog anime={unrated} onClose={vi.fn()} onSaved={vi.fn()} />,
    );

    expect(
      screen.getByRole("button", { name: "保存" }),
    ).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "8 分" }));
    expect(screen.getByRole("button", { name: "保存" })).toBeEnabled();
  });

  it("saves the rating and comment via PUT", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    const onClose = vi.fn();
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "anime-1" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <QuickRateDialog anime={unrated} onClose={onClose} onSaved={onSaved} />,
    );

    await user.click(screen.getByRole("button", { name: "10 分" }));
    await user.type(
      screen.getByLabelText("感想（可选）"),
      "乐队成长的故事",
    );
    await user.click(screen.getByRole("checkbox", { name: "多刷" }));
    await user.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
      expect(onClose).toHaveBeenCalled();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/anime/anime-1",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({
          rating: 10,
          comment: "乐队成长的故事",
          marks: ["rewatch"],
        }),
      }),
    );
  });

  it("adds marks to an already rated record without touching the score", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "anime-2" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <QuickRateDialog
        anime={{ ...unrated, id: "anime-2", rating: 9, comment: "保留我" }}
        onClose={vi.fn()}
        onSaved={onSaved}
      />,
    );

    // 已评分时对话框改称“打标记”，评分与感想带入原值。
    expect(
      screen.getByRole("dialog", { name: "打标记《孤独摇滚！》" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("感想（可选）")).toHaveValue("保留我");
    expect(screen.getByRole("button", { name: "保存" })).toBeEnabled();

    await user.click(screen.getByRole("checkbox", { name: "追原作" }));
    await user.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/anime/anime-2",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({
          rating: 9,
          comment: "保留我",
          marks: ["source"],
        }),
      }),
    );
  });

  it("sends only a single PUT even when the work has siblings (server syncs atomically)", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <QuickRateDialog
        anime={{ ...unrated, id: "s-1", series: "无职转生", rating: 9 }}
        onClose={vi.fn()}
        onSaved={onSaved}
        siblings={[
          { ...unrated, id: "s-2", series: "无职转生", rating: 10 },
          { ...unrated, id: "s-3", series: "无职转生", rating: 9.5 },
        ]}
      />,
    );

    await user.click(screen.getByRole("checkbox", { name: "等续作" }));
    await user.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/anime/s-1",
      expect.objectContaining({ method: "PUT" }),
    );
  });

  it("graduates a watching anime to watched with score, or saves notes while keeping watching", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const watchingEntry: Anime = {
      ...unrated,
      id: "w-1",
      title: "本季新番",
      status: "watching",
    };

    const { unmount } = render(
      <QuickRateDialog anime={watchingEntry} onClose={vi.fn()} onSaved={onSaved} />,
    );

    expect(
      screen.getByRole("dialog", { name: "追完了《本季新番》" }),
    ).toBeInTheDocument();

    // 默认勾选「标记为已看完」，未打分时不可保存；打分后毕业为 watched。
    const graduateBtn = screen.getByRole("button", { name: "标记看完并保存" });
    expect(graduateBtn).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "8 分" }));
    await user.click(graduateBtn);

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/anime/w-1",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({
          rating: 8,
          comment: "",
          marks: [],
          status: "watched",
        }),
      }),
    );

    unmount();

    // 取消勾选「标记为已看完」时，允许 0 分保存随追感想并保持 watching。
    render(
      <QuickRateDialog anime={watchingEntry} onClose={vi.fn()} onSaved={onSaved} />,
    );
    await user.click(
      screen.getByRole("checkbox", { name: /标记为已看完/ }),
    );
    await user.type(screen.getByLabelText("感想（可选）"), "第三集超神");
    await user.click(screen.getByRole("button", { name: "保存追番记录" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(2));
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/anime/w-1",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({
          rating: 0,
          comment: "第三集超神",
          marks: [],
          status: "watching",
        }),
      }),
    );
  });

  it("closes on escape", async () => {    const user = userEvent.setup();
    const onClose = vi.fn();
    vi.stubGlobal("fetch", vi.fn());

    render(
      <QuickRateDialog anime={unrated} onClose={onClose} onSaved={vi.fn()} />,
    );
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });
});
