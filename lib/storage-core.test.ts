import { describe, expect, it, vi } from "vitest";
import type { Anime } from "@/lib/types";
import type {
  AnimeState,
  BackupMetadata,
  BackupSnapshot,
} from "@/lib/backups/types";
import type {
  CommitInput,
  CommitResult,
  VersionedStorageAdapter,
} from "./storage";
import {
  BackupNotFoundError,
  DuplicateBangumiError,
  RevisionConflictError,
  createVersionedStorage,
} from "./storage-core";

const first: Anime = {
  id: "anime-1",
  title: "孤独摇滚！",
  season: "2022冬",
  cover: "",
  rating: 9.5,
  comment: "",
  episodes: 12,
  tags: ["音乐"],
  marks: [],
  bangumiId: 352821,
  createdAt: "2026-01-01T00:00:00.000Z",
};

const second: Anime = {
  ...first,
  id: "anime-2",
  title: "轻音少女",
  bangumiId: 1424,
  createdAt: "2026-01-02T00:00:00.000Z",
};

class MemoryAdapter implements VersionedStorageAdapter {
  state: AnimeState;
  backups: BackupSnapshot[] = [];
  commits: CommitInput[] = [];
  readCount = 0;
  conflictsRemaining = 0;
  prune = vi.fn(async () => undefined);

  constructor(data: Anime[] = [first]) {
    this.state = { revision: 0, data: structuredClone(data) };
  }

  async readState(): Promise<AnimeState> {
    this.readCount += 1;
    return structuredClone(this.state);
  }

  async commit(input: CommitInput): Promise<CommitResult> {
    this.commits.push(structuredClone(input));
    if (
      this.conflictsRemaining > 0 ||
      input.expectedRevision !== this.state.revision
    ) {
      this.conflictsRemaining = Math.max(0, this.conflictsRemaining - 1);
      return { committed: false };
    }

    this.backups.push({
      ...input.snapshot,
      data: structuredClone(this.state.data),
    });
    this.state = {
      revision: this.state.revision + 1,
      data: structuredClone(input.nextData),
    };
    return { committed: true, state: structuredClone(this.state) };
  }

  async listBackups(): Promise<BackupMetadata[]> {
    return this.backups.map((backup) => ({
      id: backup.id,
      createdAt: backup.createdAt,
      reason: backup.reason,
      recordCount: backup.recordCount,
      schemaVersion: backup.schemaVersion,
    }));
  }

  async getBackup(id: string): Promise<BackupSnapshot | null> {
    return structuredClone(
      this.backups.find((backup) => backup.id === id) ?? null,
    );
  }
}

function createStorage(adapter: MemoryAdapter) {
  let id = 0;
  return createVersionedStorage(adapter, {
    createId: () => `backup-${++id}`,
    now: () => `2026-07-29T00:00:0${id}.000Z`,
    logger: { error: vi.fn() },
  });
}

describe("createVersionedStorage", () => {
  it("normalizes nullable tags from legacy stored records", async () => {
    const legacyRecord = {
      ...first,
      tags: null,
    } as unknown as Anime;
    const storage = createStorage(new MemoryAdapter([legacyRecord]));

    await expect(storage.getAll()).resolves.toEqual([
      { ...first, tags: [] },
    ]);
    await expect(storage.getState()).resolves.toMatchObject({
      data: [{ ...first, tags: [] }],
    });
  });

  it("commits an add with a snapshot of the previous state", async () => {
    const adapter = new MemoryAdapter();
    const storage = createStorage(adapter);

    await storage.add(second);

    expect(adapter.commits[0]).toMatchObject({
      expectedRevision: 0,
      previousData: [first],
      reason: "add",
      nextData: [first, second],
      snapshot: {
        id: "backup-1",
        reason: "add",
        recordCount: 1,
        schemaVersion: 1,
      },
    });
    expect(adapter.backups[0].data).toEqual([first]);
    expect(adapter.prune).toHaveBeenCalledWith(30);
  });

  it("re-reads and reapplies a mutation after a revision conflict", async () => {
    const adapter = new MemoryAdapter([first, second]);
    adapter.conflictsRemaining = 1;
    const storage = createStorage(adapter);

    await storage.remove(first.id);

    expect(adapter.readCount).toBe(2);
    expect(adapter.commits).toHaveLength(2);
    expect(adapter.state.data).toEqual([second]);
  });

  it("does not overwrite data after three revision conflicts", async () => {
    const adapter = new MemoryAdapter([first, second]);
    adapter.conflictsRemaining = 3;
    const storage = createStorage(adapter);

    await expect(storage.remove(first.id)).rejects.toBeInstanceOf(
      RevisionConflictError,
    );
    expect(adapter.state.data).toEqual([first, second]);
    expect(adapter.commits).toHaveLength(3);
  });

  it("checks duplicate Bangumi ids inside every retried add", async () => {
    const adapter = new MemoryAdapter([first]);
    const originalCommit = adapter.commit.bind(adapter);
    adapter.commit = async (input) => {
      if (adapter.commits.length === 0) {
        adapter.state = {
          revision: 1,
          data: [{ ...second, id: "competing-record" }],
        };
      }
      return originalCommit(input);
    };
    const storage = createStorage(adapter);

    await expect(
      storage.add({ ...second, id: "requested-record" }),
    ).rejects.toMatchObject({
      name: "DuplicateBangumiError",
      existingId: "competing-record",
    });
    expect(adapter.state.data).toHaveLength(1);
  });

  it("rejects an update that takes another record's Bangumi id", async () => {
    const adapter = new MemoryAdapter([first, second]);
    const storage = createStorage(adapter);

    await expect(
      storage.update(first.id, { bangumiId: second.bangumiId }),
    ).rejects.toBeInstanceOf(DuplicateBangumiError);
    expect(adapter.commits).toHaveLength(0);
  });

  it("restores a snapshot while preserving the pre-restore state", async () => {
    const adapter = new MemoryAdapter([first]);
    const storage = createStorage(adapter);
    await storage.add(second);
    const originalBackupId = adapter.backups[0].id;

    await storage.restore(originalBackupId);

    expect(adapter.state.data).toEqual([first]);
    expect(adapter.backups).toHaveLength(2);
    expect(adapter.backups[1]).toMatchObject({
      reason: "restore",
      data: [first, second],
    });
  });

  it("reports a missing restore target without creating a snapshot", async () => {
    const adapter = new MemoryAdapter();
    const storage = createStorage(adapter);

    await expect(storage.restore("missing")).rejects.toBeInstanceOf(
      BackupNotFoundError,
    );
    expect(adapter.commits).toHaveLength(0);
  });

  it("keeps a successful write when best-effort pruning fails", async () => {
    const adapter = new MemoryAdapter();
    adapter.prune.mockRejectedValueOnce(new Error("cleanup unavailable"));
    const logger = { error: vi.fn() };
    const storage = createVersionedStorage(adapter, {
      createId: () => "backup-1",
      now: () => "2026-07-29T00:00:00.000Z",
      logger,
    });

    await expect(storage.add(second)).resolves.toBeUndefined();
    expect(adapter.state.data).toEqual([first, second]);
    expect(logger.error).toHaveBeenCalledWith(
      "Failed to prune backup history:",
      expect.any(Error),
    );
  });

  it("atomically syncs marks across same-series entries in a single snapshot on update", async () => {
    const s1: Anime = {
      ...first,
      id: "s1",
      series: "无职转生",
      rating: 9,
      comment: "第一季感想",
      marks: [],
    };
    const s2: Anime = {
      ...second,
      id: "s2",
      series: "无职转生",
      rating: 10,
      comment: "第二季感想",
      marks: [],
    };
    const other: Anime = {
      ...second,
      id: "other",
      bangumiId: 9999,
      series: "其他作品",
      marks: [],
    };
    const adapter = new MemoryAdapter([s1, s2, other]);
    const storage = createStorage(adapter);

    await storage.update("s1", { rating: 9.5, marks: ["rewatch", "sequel"] });

    // 只写一次存储、只生成一份快照。
    expect(adapter.commits).toHaveLength(1);
    expect(adapter.backups).toHaveLength(1);

    const updatedS1 = adapter.state.data.find((item) => item.id === "s1");
    const updatedS2 = adapter.state.data.find((item) => item.id === "s2");
    const untouched = adapter.state.data.find((item) => item.id === "other");

    expect(updatedS1?.marks).toEqual(["rewatch", "sequel"]);
    expect(updatedS1?.rating).toBe(9.5);
    // 同作品兄弟同步标记，但不动它的评分和感想。
    expect(updatedS2?.marks).toEqual(["rewatch", "sequel"]);
    expect(updatedS2?.rating).toBe(10);
    expect(updatedS2?.comment).toBe("第二季感想");
    expect(untouched?.marks).toEqual([]);
  });

  it("merges and syncs marks atomically when adding a new entry to an existing series", async () => {
    const s1: Anime = {
      ...first,
      id: "s1",
      series: "芙莉莲",
      marks: ["rewatch"],
    };
    const adapter = new MemoryAdapter([s1]);
    const storage = createStorage(adapter);

    await storage.add({
      ...second,
      id: "s2",
      series: "芙莉莲",
      marks: ["sequel"],
    });

    expect(adapter.commits).toHaveLength(1);
    expect(adapter.backups).toHaveLength(1);
    expect(adapter.state.data.map((item) => item.marks)).toEqual([
      ["rewatch", "sequel"],
      ["rewatch", "sequel"],
    ]);
  });
});
