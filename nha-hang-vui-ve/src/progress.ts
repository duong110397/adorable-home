import { parseGameState } from './game/save';
import { createInitialState, type GameState } from './game/state';
import type { SaveRecord } from './shared/api';

export interface StartingProgress {
  readonly state: GameState;
  /** Revision trên server mà lần lưu tiếp theo dựa vào. */
  readonly revision: number;
  /** Cần đẩy ngay lên server vì server chưa có bản này. */
  readonly needsUpload: boolean;
  /** Đang dùng bản lưu khách trên máy; dọn nó sau khi lưu lên server thành công. */
  readonly adoptedGuestSave: boolean;
  readonly message: string | null;
}

export interface ProgressSources {
  readonly cloud: SaveRecord | null;
  /** Bản dự phòng trên máy của chính tài khoản này. */
  readonly localBackup: GameState | null;
  /** Bản lưu khi chơi chưa đăng nhập (trước khi có tài khoản). */
  readonly guest: GameState | null;
  readonly now: number;
}

/** Chọn tiến trình để bắt đầu: không bao giờ bỏ bản mới hơn. */
export function chooseStartingProgress({ cloud, localBackup, guest, now }: ProgressSources): StartingProgress {
  const revision = cloud?.revision ?? 0;
  const cloudState = cloud ? parseGameState(cloud.state, now) : null;

  if (cloudState && localBackup && localBackup.lastUpdatedAt > cloudState.lastUpdatedAt) {
    return {
      state: localBackup,
      revision,
      needsUpload: true,
      adoptedGuestSave: false,
      message: 'Đã khôi phục tiến trình chưa kịp đồng bộ trên máy này.',
    };
  }
  if (cloudState) return { state: cloudState, revision, needsUpload: false, adoptedGuestSave: false, message: null };
  if (localBackup) return { state: localBackup, revision, needsUpload: true, adoptedGuestSave: false, message: null };
  if (guest) {
    return {
      state: guest,
      revision,
      needsUpload: true,
      adoptedGuestSave: true,
      message: 'Đã chuyển nhà hàng đang chơi trên máy này vào tài khoản của bạn.',
    };
  }
  return {
    state: createInitialState(now),
    revision,
    needsUpload: true,
    adoptedGuestSave: false,
    message: 'Chào mừng chủ nhà hàng mới! 🎉',
  };
}
