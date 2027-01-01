import { describe, expect, it } from "vitest";
import type { Anime } from "@/lib/types";
import {
  countActiveArchiveFilters,
  DEFAULT_ARCHIVE_FILTERS,
  filterAnime,
  filterAnimeByWorks,
  getArchiveOptions,
  getArchiveStats,
  groupArchive,
  groupWorksByOrder,
  parseArchiveFilters,
  serializeArchiveFilters,
} from "./filter";
import { groupIntoWorks } from "./works";

const records: Anime[] = [
  {
    id: "anime-1",
    title: "孤独摇滚！",
    originalTitle: "ぼっち・ざ・ろっく！",
    season: "2024夏",
    cover: "",
    rating: 9,
    comment: "喜欢乐队成长的过程",
    episodes: 12,
    tags: ["音乐", "日常"],
    createdAt: "2024-07-01T00:00:00.000Z",
  },
  {
    id: "anime-2",
    title: "摇曳露营",
    season: "2024夏",
    cover: "",
    rating: 8.5,
    comment: "适合放松",
    episodes: 12,
    tags: ["日常", "治愈"],
    createdAt: "2024-08-01T00:00:00.000Z",
  },
  {
    id: "anime-3",
    title: "葬送的芙莉莲",
    season: "2025春",
    cover: "",
    rating: 9.5,
    comment: "关于时间与记忆",
    episodes: 28,
    tags: ["奇幻", "治愈"],
    createdAt: "2025-01-01T00:00:00.000Z",
  },
  {
    id: "anime-4",
    title: "命运石之门",
    season: "2024冬",
    cover: "",
    rating: 10,
    comment: "",
    episodes: 24,
    tags: ["科幻"],
    createdAt: "2024-10-01T00:00:00.000Z",
  },
];

describe("archive active filter count", () => {
  it("counts every effective filter, excluding sort preference", () => {
    expect(countActiveArchiveFilters(DEFAULT_ARCHIVE_FILTERS)).toBe(0);
    expect(
      countActiveArchiveFilters({
        ...DEFAULT_ARCHIVE_FILTERS,
        q: "音乐",
        year: "2024",
        season: "夏",
        marks: ["rewatch"],
        rating: 8,
      }),
    ).toBe(5);
    // 多选标记按个数计入活动筛选数。
    expect(
      countActiveArchiveFilters({
        ...DEFAULT_ARCHIVE_FILTERS,
        marks: ["rewatch", "source"],
      }),
    ).toBe(2);
  });
});

describe("archive filter URL state", () => {
  it("parses supported URL values and normalizes them", () => {
    expect(
      parseArchiveFilters({
        q: "  音乐  ",
        year: "2024",
        season: "夏",
        // 旧版 tag 参数已退出筛选范围，必须被忽略而不是报错。
        tag: "治愈,日常",
        mark: "source,rewatch,source",
        rating: "8.3",
        sort: "title",
      }),
    ).toEqual({
      q: "音乐",
      year: "2024",
      season: "夏",
      format: "",
      // 去重并按内置顺序排列，未知标记被丢弃。
      marks: ["rewatch", "source"],
      rating: 8.5,
      scope: "solo",
      group: "season",
      direction: "desc",
    });
  });

  it("parses, serializes, and filters format (tv vs movie) with legacy tv default", () => {
    expect(parseArchiveFilters({ format: "movie" })).toMatchObject({
      format: "movie",
    });
    expect(parseArchiveFilters({ format: "invalid" })).toMatchObject({
      format: "",
    });
    expect(
      serializeArchiveFilters({
        ...DEFAULT_ARCHIVE_FILTERS,
        format: "movie",
      }).toString(),
    ).toBe("format=movie");

    const mixed = [
      { ...records[0], id: "legacy-tv", format: undefined },
      { ...records[1], id: "explicit-tv", format: "tv" as const },
      { ...records[2], id: "movie-1", format: "movie" as const },
    ];
    expect(
      filterAnime(mixed, { ...DEFAULT_ARCHIVE_FILTERS, format: "movie" }).map(
        (item) => item.id,
      ),
    ).toEqual(["movie-1"]);
    expect(
      filterAnime(mixed, { ...DEFAULT_ARCHIVE_FILTERS, format: "tv" })
        .map((item) => item.id)
        .sort(),
    ).toEqual(["explicit-tv", "legacy-tv"]);
  });

  it("drops unknown marks from the URL instead of failing", () => {
    expect(
      parseArchiveFilters({ mark: "rewatch,not-a-mark," }),
    ).toMatchObject({ marks: ["rewatch"] });
    expect(parseArchiveFilters({})).toMatchObject({ marks: [] });
  });

  it("parses group and direction values", () => {
    expect(
      parseArchiveFilters({ group: "rating", dir: "asc" }),
    ).toMatchObject({ group: "rating", direction: "asc" });
  });

  it("maps legacy grouping parameters onto the season dimension", () => {
    expect(parseArchiveFilters({ group: "year" })).toMatchObject({
      group: "season",
    });
    expect(parseArchiveFilters({ sort: "added" })).toMatchObject({
      group: "season",
    });
  });

  it("ignores invalid values and uses safe defaults", () => {
    expect(
      parseArchiveFilters({
        year: "24",
        season: "雨",
        rating: "many",
        group: "unknown",
        dir: "sideways",
      }),
    ).toEqual(DEFAULT_ARCHIVE_FILTERS);
  });

  it("reads the first value when a server query parameter is repeated", () => {
    expect(
      parseArchiveFilters({
        year: ["2025", "2024"],
        season: ["秋", "夏"],
      }),
    ).toMatchObject({
      year: "2025",
      season: "秋",
    });
  });

  it("parses URLSearchParams with the same rules", () => {
    const params = new URLSearchParams(
      "q=%E4%B9%90%E9%98%9F&year=2023&rating=10&group=rating&dir=asc",
    );

    expect(parseArchiveFilters(params)).toMatchObject({
      q: "乐队",
      year: "2023",
      rating: 10,
      group: "rating",
      direction: "asc",
    });
  });

  it("serializes only non-default filters in a stable order", () => {
    expect(
      serializeArchiveFilters({
        ...DEFAULT_ARCHIVE_FILTERS,
        year: "2024",
        rating: 8,
      }).toString(),
    ).toBe("year=2024&rating=8");

    expect(
      serializeArchiveFilters({
        ...DEFAULT_ARCHIVE_FILTERS,
        marks: ["rewatch", "sequel"],
      }).toString(),
    ).toBe("mark=rewatch%2Csequel");

    expect(
      serializeArchiveFilters({
        ...DEFAULT_ARCHIVE_FILTERS,
        group: "rating",
        direction: "asc",
      }).toString(),
    ).toBe("group=rating&dir=asc");
  });
});

describe("archive filtering and grouping", () => {
  it.each([
    ["孤独", ["anime-1"]],
    ["ぼっち", ["anime-1"]],
    // “音乐”只出现在 anime-1 的标签里：标签已退出搜索范围，因此不再命中。
    ["音乐", []],
    ["乐队", ["anime-1"]],
  ])("searches title, original title, and comment for %s", (query, ids) => {
    expect(
      filterAnime(records, {
        ...DEFAULT_ARCHIVE_FILTERS,
        q: query,
      }).map((anime) => anime.id),
    ).toEqual(ids);
  });

  it("filters by mark at the work level, not the entry level", () => {
    // 同一作品的三个条目里只有第一条打了“多刷”，但整部作品都应保留。
    const workRecords: Anime[] = [
      { ...records[0], id: "w-1", title: "甲", series: "甲作品", marks: ["rewatch"] },
      { ...records[1], id: "w-2", title: "甲 第二季", series: "甲作品" },
      { ...records[2], id: "w-3", title: "乙", series: "乙作品", marks: ["sequel"] },
    ];
    const byMark = (marks: string[]) =>
      filterAnimeByWorks(workRecords, {
        ...DEFAULT_ARCHIVE_FILTERS,
        scope: "work",
        marks,
      })
        .map((anime) => anime.id)
        .sort();

    expect(byMark(["rewatch"])).toEqual(["w-1", "w-2"]);
    expect(byMark(["sequel"])).toEqual(["w-3"]);
    expect(byMark([])).toEqual(["w-1", "w-2", "w-3"]);
  });

  it("still applies entry-level conditions inside a mark-selected work", () => {
    const workRecords: Anime[] = [
      { ...records[0], id: "w-1", title: "甲", season: "2024夏", series: "甲作品", marks: ["rewatch"] },
      { ...records[1], id: "w-2", title: "甲 第二季", season: "2025春", series: "甲作品" },
    ];
    expect(
      filterAnimeByWorks(workRecords, {
        ...DEFAULT_ARCHIVE_FILTERS,
        scope: "work",
        marks: ["rewatch"],
        year: "2024",
      }).map((anime) => anime.id),
    ).toEqual(["w-1"]);
  });

  it("keeps every record in the solo view and merges only in the work view", () => {
    const mixed: Anime[] = [
      { ...records[0], id: "s-1", title: "独作", series: undefined },
      { ...records[1], id: "g-1", title: "甲", series: "甲作品" },
      { ...records[2], id: "g-2", title: "甲 第二季", series: "甲作品" },
    ];
    const base = { ...DEFAULT_ARCHIVE_FILTERS, marks: [] as string[] };
    // 两个视图看到的是同一批记录：scope 只影响渲染方式，不参与过滤。
    const soloIds = filterAnimeByWorks(mixed, { ...base, scope: "solo" })
      .map((a) => a.id)
      .sort();
    const workIds = filterAnimeByWorks(mixed, { ...base, scope: "work" })
      .map((a) => a.id)
      .sort();

    expect(soloIds).toEqual(["g-1", "g-2", "s-1"]);
    expect(workIds).toEqual(soloIds);

    // 差别只体现在合并：276 条记录会得到 213 + 26 = 239 部作品。
    expect(groupIntoWorks(mixed).map((w) => w.key).sort()).toEqual([
      "s-1",
      "甲作品",
    ]);
  });

  it("orders works by latest season or by highest rating", () => {
    const works = groupIntoWorks([
      { ...records[0], id: "a", series: "甲作品", rating: 7 },
      {
        ...records[1],
        id: "a2",
        series: "甲作品",
        rating: 9,
        season: "2025春",
      },
      {
        ...records[2],
        id: "b",
        series: "乙作品",
        rating: 10,
        season: "2020冬",
      },
    ]);

    // 季度维度按最新档期：甲作品最新是 2025春，排在乙作品(2020冬)前。
    const bySeason = groupWorksByOrder(works, {
      group: "season",
      direction: "desc",
    });
    expect(bySeason[0].works.map((w) => w.key)).toEqual(["甲作品"]);

    // 评分维度按最高分：甲作品最高 9（不是平均分），乙作品 10 在前。
    const byRating = groupWorksByOrder(works, {
      group: "rating",
      direction: "desc",
    });
    expect(byRating[0].label).toBe("★ 10.0");
    expect(byRating[0].works.map((w) => w.key)).toEqual(["乙作品"]);
  });

  it("keeps unrated works at the end in both rating directions", () => {
    const works = groupIntoWorks([
      { ...records[0], id: "u1", series: "未评作品", rating: 0 },
      { ...records[1], id: "r1", series: "低分作品", rating: 6 },
      { ...records[2], id: "r2", series: "高分作品", rating: 9.5 },
    ]);

    const asc = groupWorksByOrder(works, { group: "rating", direction: "asc" });
    expect(asc.map((g) => g.label)).toEqual(["★ 6.0", "★ 9.5", "未评分"]);

    const desc = groupWorksByOrder(works, { group: "rating", direction: "desc" });
    expect(desc.map((g) => g.label)).toEqual(["★ 9.5", "★ 6.0", "未评分"]);
  });

  it("requires every active condition to hold at once", () => {
    expect(
      filterAnime(records, {
        q: "",
        year: "2024",
        season: "夏",
        format: "",
        marks: [],
        rating: 8,
        scope: "solo",
        group: "season",
        direction: "desc",
      }).map((anime) => anime.id),
    ).toEqual(["anime-1", "anime-2"]);
  });

  it("filters by mark and requires every selected mark", () => {
    const marked: Anime[] = [
      { ...records[0], id: "m-1", title: "甲", marks: ["rewatch"] },
      { ...records[1], id: "m-2", title: "乙", marks: ["rewatch", "source"] },
      { ...records[2], id: "m-3", title: "丙", marks: ["source"] },
      // 存量记录没有 marks 字段，必须视为无标记而不是报错。
      { ...records[3], id: "m-4", title: "丁", marks: undefined },
    ];
    // 标记是作品层维度，必须走 filterAnimeByWorks。
    const byMark = (marks: string[]) =>
      filterAnimeByWorks(marked, {
        ...DEFAULT_ARCHIVE_FILTERS,
        marks,
      })
        .map((anime) => anime.id)
        .sort();

    expect(byMark(["rewatch"])).toEqual(["m-1", "m-2"]);
    // 多选取交集：同时要“多刷”和“追原作”只剩乙。
    expect(byMark(["rewatch", "source"])).toEqual(["m-2"]);
    expect(byMark(["sequel"])).toEqual([]);
  });

  it("orders the season dimension by broadcast season without mutating input", () => {
    const original = structuredClone(records);

    expect(
      filterAnime(records, {
        ...DEFAULT_ARCHIVE_FILTERS,
        group: "season",
        direction: "desc",
      }).map((anime) => anime.id),
    ).toEqual(["anime-3", "anime-4", "anime-1", "anime-2"]);
    expect(records).toEqual(original);
  });

  it("orders by rating according to the direction", () => {
    expect(
      filterAnime(records, {
        ...DEFAULT_ARCHIVE_FILTERS,
        group: "rating",
        direction: "asc",
      }).map((anime) => anime.id),
    ).toEqual(["anime-2", "anime-1", "anime-3", "anime-4"]);
  });

  it("groups one row per broadcast season with month labels", () => {
    const groups = groupArchive(records, {
      group: "season",
      direction: "desc",
    });

    expect(groups.map((group) => group.label)).toEqual([
      "2025年1月",
      "2024年10月",
      "2024年4月",
    ]);
    expect(groups[2].records.map((anime) => anime.id)).toEqual([
      "anime-1",
      "anime-2",
    ]);
  });

  it("groups by rating buckets without season dividers and supports ascending order", () => {
    const desc = groupArchive(records, {
      group: "rating",
      direction: "desc",
    });

    expect(desc.map((group) => group.label)).toEqual([
      "★ 10.0",
      "★ 9.5",
      "★ 9.0",
      "★ 8.5",
    ]);
    expect(desc[2].records.map((anime) => anime.id)).toEqual(["anime-1"]);

    const asc = groupArchive(records, {
      group: "rating",
      direction: "asc",
    });
    expect(asc.map((group) => group.label)).toEqual([
      "★ 8.5",
      "★ 9.0",
      "★ 9.5",
      "★ 10.0",
    ]);
  });

  it("orders same-rating records by broadcast season within a bucket", () => {
    const sameRating: Anime[] = [
      { ...records[0], id: "old", season: "2023秋" },
      { ...records[0], id: "new", season: "2025冬" },
      { ...records[0], id: "mid", season: "2024春" },
    ];

    const desc = groupArchive(sameRating, {
      group: "rating",
      direction: "desc",
    });
    expect(desc).toHaveLength(1);
    expect(desc[0].records.map((anime) => anime.id)).toEqual([
      "new",
      "mid",
      "old",
    ]);

    const asc = groupArchive(sameRating, {
      group: "rating",
      direction: "asc",
    });
    expect(asc[0].records.map((anime) => anime.id)).toEqual([
      "old",
      "mid",
      "new",
    ]);
  });

  it("places unrated records in a bottom 未评分 bucket", () => {
    const withUnrated: Anime[] = [
      ...records,
      { ...records[0], id: "anime-0", title: "未评分作品", rating: 0 },
    ];

    const groups = groupArchive(withUnrated, {
      group: "rating",
      direction: "desc",
    });

    const last = groups[groups.length - 1];
    expect(last.label).toBe("未评分");
    expect(last.records.map((anime) => anime.id)).toEqual(["anime-0"]);
  });


  it("returns unique browse options and archive statistics", () => {
    expect(getArchiveOptions(records)).toEqual({
      years: ["2025", "2024"],
    });
    expect(getArchiveStats(records)).toEqual({
      total: 4,
      watchingCount: 0,
      seasonCount: 3,
      earliestYear: "2024",
      latestYear: "2025",
    });

    expect(
      getArchiveStats([
        ...records,
        { ...records[0], id: "w-1", status: "watching", season: "2027春" },
      ]),
    ).toEqual({
      total: 4,
      watchingCount: 1,
      seasonCount: 3,
      earliestYear: "2024",
      latestYear: "2025",
    });
  });

  it("returns safe empty options and statistics", () => {
    expect(getArchiveOptions([])).toEqual({ years: [] });
    expect(getArchiveStats([])).toEqual({
      total: 0,
      watchingCount: 0,
      seasonCount: 0,
      earliestYear: null,
      latestYear: null,
    });
  });
});

