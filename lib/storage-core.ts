import { nanoid } from "nanoid";
import { isAnimeFormat } from "@/lib/anime/format";
import { normalizeMarks } from "@/lib/anime/marks";
import { isAnimeStatus } from "@/lib/anime/status";
import type {
  AnimeState,
  BackupReason,
} from "@/lib/backups/types";
import type { Anime, AnimeInput } from "@/lib/types";
import type {
  Storage,
  VersionedStorageAdapter,
} from "@/lib/storage";

const DEFAULT_BACKUP_LIMIT = 30;
const DEFAULT_MAX_ATTEMPTS = 3;

export class DuplicateBangumiError extends Error {
  readonly code = "duplicate_bangumi";
  existingId: string;

  constructor(existingId: string) {
    super("该 Bangumi 条目已收录");
    this.name = "DuplicateBangumiError";
    this.existingId = existingId;
  }
}

export class RevisionConflictError extends Error {
  readonly code = "revision_conflict";

  constructor() {
    super("数据已被其他操作更新，请刷新后重试");
    this.name = "RevisionConflictError";
  }
}

export class BackupNotFoundError extends Error {
  readonly code = "backup_not_found";

  constructor(id: string) {
    super(`备份 ${id} 不存在`);
    this.name = "BackupNotFoundError";
  }
}

export class AnimeNotFoundError extends Error {
  readonly code = "anime_not_found";

  constructor(id: string) {
    super(`Anime with id ${id} not found`);
    this.name = "AnimeNotFoundError";
  }
}

interface VersionedStorageOptions {
  createId?: () => string;
  now?: () => string;
  maxAttempts?: number;
  backupLimit?: number;
  logger?: Pick<Console, "error">;
}

function cloneData(data: Anime[]): Anime[] {
  return structuredClone(data);
}

function normalizeStoredData(data: Anime[]): Anime[] {
  return data.map((anime) => {
    const cloned = structuredClone(anime);
    return {
      ...cloned,
      tags: Array.isArray(cloned.tags)
        ? cloned.tags.filter((tag): tag is string => typeof tag === "string")
        : [],
      // marks 晚于大部分存量记录存在，读取边界补齐空数组。
      // 这里只做类型兜底而不丢弃未知取值：词表调整后老标记仍要能显示。
      marks: Array.isArray(cloned.marks)
        ? cloned.marks.filter(
            (mark): mark is string => typeof mark === "string",
          )
        : [],
      // series 空串归一成 undefined，避免出现一个空名字的作品集。
      series:
        typeof cloned.series === "string" && cloned.series.trim().length > 0
          ? cloned.series.trim()
          : undefined,
      // format 仅保留有效枚举值，缺失或旧数据留 undefined（展示与筛选默认视为 tv）。
      format: isAnimeFormat(cloned.format) ? cloned.format : undefined,
      // status 仅保留有效枚举值，缺失或旧数据留 undefined（展示与筛选默认视为 watched）。
      status: isAnimeStatus(cloned.status) ? cloned.status : undefined,
    };
  });
}

function sortedForDisplay(data: Anime[]): Anime[] {
  return normalizeStoredData(data).sort(
    (a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

function duplicateBangumi(
  data: Anime[],
  bangumiId: number | undefined,
  excludeId?: string,
): Anime | undefined {
  if (bangumiId === undefined) return undefined;
  return data.find(
    (anime) => anime.bangumiId === bangumiId && anime.id !== excludeId,
  );
}

export function createVersionedStorage(
  adapter: VersionedStorageAdapter,
  options: VersionedStorageOptions = {},
): Storage {
  const createId = options.createId ?? (() => nanoid(16));
  const now = options.now ?? (() => new Date().toISOString());
  const maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  const backupLimit = options.backupLimit ?? DEFAULT_BACKUP_LIMIT;
  const logger = options.logger ?? console;

  async function pruneBestEffort(): Promise<void> {
    try {
      await adapter.prune(backupLimit);
    } catch (error) {
      logger.error("Failed to prune backup history:", error);
    }
  }

  async function mutate(
    reason: BackupReason,
    transform: (current: Anime[]) => Anime[],
  ): Promise<AnimeState> {
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const current = await adapter.readState();
      const currentData = normalizeStoredData(current.data);
      const nextData = transform(cloneData(currentData));
      const result = await adapter.commit({
        expectedRevision: current.revision,
        previousData: cloneData(currentData),
        nextData: cloneData(nextData),
        reason,
        snapshot: {
          id: createId(),
          createdAt: now(),
          reason,
          recordCount: currentData.length,
          schemaVersion: 1,
        },
      });

      if (result.committed) {
        await pruneBestEffort();
        return {
          revision: result.state.revision,
          data: cloneData(result.state.data),
        };
      }
    }

    throw new RevisionConflictError();
  }

  return {
    async getAll() {
      return sortedForDisplay((await adapter.readState()).data);
    },

    async getState() {
      const state = await adapter.readState();
      return {
        revision: state.revision,
        data: normalizeStoredData(state.data),
      };
    },

    async findByBangumiId(bangumiId: number) {
      const state = await adapter.readState();
      return (
        normalizeStoredData(state.data).find(
          (anime) => anime.bangumiId === bangumiId,
        ) ?? null
      );
    },

    async add(anime: Anime) {
      await mutate("add", (current) => {
        if (current.some((item) => item.id === anime.id)) {
          throw new Error(`Anime with id ${anime.id} already exists`);
        }
        const duplicate = duplicateBangumi(current, anime.bangumiId);
        if (duplicate) throw new DuplicateBangumiError(duplicate.id);

        const nextRecord = structuredClone(anime);
        const seriesName = nextRecord.series?.trim();
        if (!seriesName) {
          return [...current, nextRecord];
        }

        // 标记属于整部作品：新增同系列条目时在同一次原子写入中合并同步标记，
        // 既避免新建条目丢掉老季标记，也不产生多次快照。
        const siblings = current.filter(
          (item) => item.series?.trim() === seriesName,
        );
        if (siblings.length === 0) {
          return [...current, nextRecord];
        }

        const mergedMarks = normalizeMarks([
          ...(nextRecord.marks ?? []),
          ...siblings.flatMap((item) => item.marks ?? []),
        ]);
        nextRecord.marks = mergedMarks;

        return [
          ...current.map((item) =>
            item.series?.trim() === seriesName
              ? { ...item, marks: [...mergedMarks] }
              : item,
          ),
          nextRecord,
        ];
      });
    },

    async update(id: string, data: Partial<AnimeInput>) {
      await mutate("update", (current) => {
        const index = current.findIndex((anime) => anime.id === id);
        if (index === -1) throw new AnimeNotFoundError(id);

        const next = { ...current[index], ...structuredClone(data) };
        const duplicate = duplicateBangumi(current, next.bangumiId, id);
        if (duplicate) throw new DuplicateBangumiError(duplicate.id);

        current[index] = next;

        // 当本次更新显式修改了标记且条目归属作品集时，原子同步全部同作品条目，
        // 只产生一份备份快照，避免前端循环 PUT 引发乐观锁冲突与快照浪费。
        const hasMarksUpdate = Object.prototype.hasOwnProperty.call(
          data,
          "marks",
        );
        const seriesName = next.series?.trim();
        if (hasMarksUpdate && seriesName) {
          const syncedMarks = [...(next.marks ?? [])];
          for (let i = 0; i < current.length; i += 1) {
            if (i !== index && current[i].series?.trim() === seriesName) {
              current[i] = { ...current[i], marks: [...syncedMarks] };
            }
          }
        }

        return current;
      });
    },

    async remove(id: string) {
      await mutate("delete", (current) => {
        const filtered = current.filter((anime) => anime.id !== id);
        if (filtered.length === current.length) {
          throw new AnimeNotFoundError(id);
        }
        return filtered;
      });
    },

    async listBackups() {
      return adapter.listBackups();
    },

    async getBackup(id: string) {
      const backup = await adapter.getBackup(id);
      return backup
        ? { ...backup, data: normalizeStoredData(backup.data) }
        : null;
    },

    async replaceAll(data: Anime[], reason: "import") {
      return mutate(reason, () => cloneData(data));
    },

    async restore(id: string) {
      const backup = await adapter.getBackup(id);
      if (!backup) throw new BackupNotFoundError(id);
      return mutate("restore", () => normalizeStoredData(backup.data));
    },
  };
}
