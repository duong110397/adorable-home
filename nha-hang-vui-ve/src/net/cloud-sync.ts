import type { GameState } from '../game/state';
import type { SaveRecord } from '../shared/api';
import { api, ApiError, conflictOf } from './api';

export type SyncStatus = 'saved' | 'saving' | 'offline' | 'expired';

export interface CloudSyncOptions {
  readonly revision: number;
  readonly onStatus: (status: SyncStatus) => void;
  /** Thiết bị khác đã lưu bản mới hơn: người gọi nên chuyển sang dùng bản này. */
  readonly onConflict: (save: SaveRecord) => void;
  /** Lần đầu lưu thành công (dùng để dọn bản lưu khách trên máy). */
  readonly onFirstSaved?: () => void;
}

/**
 * Đẩy tiến trình lên server, luôn chỉ gửi bản mới nhất và không bao giờ gửi song song
 * (để revision luôn khớp).
 */
export class CloudSync {
  private revision: number;
  private pending: GameState | null = null;
  private draining: Promise<void> | null = null;
  private status: SyncStatus = 'saved';
  private savedOnce = false;

  constructor(private readonly options: CloudSyncOptions) {
    this.revision = options.revision;
  }

  get currentStatus(): SyncStatus {
    return this.status;
  }

  queue(state: GameState): void {
    if (this.status === 'expired') return;
    this.pending = state;
    this.draining ??= this.drain().finally(() => {
      this.draining = null;
    });
  }

  /** Chờ tới khi mọi bản đang chờ đã được gửi xong (dùng trước khi đăng xuất). */
  async flush(state: GameState): Promise<void> {
    this.queue(state);
    await this.draining;
  }

  /** Gửi lần cuối khi trang đóng; `keepalive` cho phép yêu cầu chạy tiếp sau khi tab đóng. */
  sendOnExit(state: GameState): void {
    if (this.status === 'expired' || this.draining) return;
    api.putSave({ state, baseRevision: this.revision }, true).catch(() => undefined);
  }

  private setStatus(status: SyncStatus): void {
    if (this.status === status) return;
    this.status = status;
    this.options.onStatus(status);
  }

  private async drain(): Promise<void> {
    this.setStatus('saving');
    while (this.pending) {
      const state = this.pending;
      this.pending = null;
      try {
        const result = await api.putSave({ state, baseRevision: this.revision });
        this.revision = result.revision;
        if (!this.savedOnce) {
          this.savedOnce = true;
          this.options.onFirstSaved?.();
        }
      } catch (error) {
        this.handleError(error);
        return;
      }
    }
    this.setStatus('saved');
  }

  private handleError(error: unknown): void {
    const conflict = conflictOf(error);
    if (conflict) {
      this.revision = conflict.save.revision;
      this.pending = null;
      this.setStatus('saved');
      this.options.onConflict(conflict.save);
      return;
    }
    if (error instanceof ApiError && error.status === 401) {
      this.pending = null;
      this.setStatus('expired');
      return;
    }
    console.warn('Chưa đồng bộ được tiến trình:', error);
    this.setStatus('offline');
  }
}
