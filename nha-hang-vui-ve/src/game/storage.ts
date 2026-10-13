import { deserialize } from './save';
import type { GameState } from './state';

/** Bản lưu cũ khi chưa có tài khoản (chơi trên máy, không đăng nhập). */
export const GUEST_SAVE_KEY = 'nha-hang-vui-ve:save';
const USER_SAVE_PREFIX = 'nha-hang-vui-ve:user:';
const BACKUP_PREFIX = 'nha-hang-vui-ve:backup:';

/** Bản sao dự phòng trên máy của tiến trình theo tài khoản, dùng khi chưa đồng bộ được lên server. */
export const userSaveKey = (username: string): string => `${USER_SAVE_PREFIX}${username}`;

export type LoadResult =
  | { readonly kind: 'empty' }
  | { readonly kind: 'loaded'; readonly state: GameState }
  /** Bản lưu không đọc được; dữ liệu gốc đã được chép sang `backupKey` để không bị ghi đè. */
  | { readonly kind: 'corrupt'; readonly backupKey: string | null };

export function loadGame(storage: Storage, key: string, now: number = Date.now()): LoadResult {
  let raw: string | null;
  try {
    raw = storage.getItem(key);
  } catch (error) {
    console.warn('Không đọc được bản lưu:', error);
    return { kind: 'corrupt', backupKey: null };
  }
  if (raw === null) return { kind: 'empty' };

  const state = deserialize(raw, now);
  if (state) return { kind: 'loaded', state };

  const backupKey = `${BACKUP_PREFIX}${now}`;
  try {
    storage.setItem(backupKey, raw);
    console.warn(`Bản lưu không đọc được, đã sao lưu vào "${backupKey}".`);
    return { kind: 'corrupt', backupKey };
  } catch (error) {
    console.warn('Không sao lưu được bản lưu hỏng:', error);
    return { kind: 'corrupt', backupKey: null };
  }
}

export function saveGame(storage: Storage, key: string, state: GameState): boolean {
  try {
    storage.setItem(key, JSON.stringify(state));
    return true;
  } catch (error) {
    console.warn('Không lưu được game:', error);
    return false;
  }
}

/** Chuyển bản lưu sang khóa sao lưu thay vì xóa, để không bao giờ mất dữ liệu. */
export function archiveSave(storage: Storage, key: string, now: number = Date.now()): void {
  try {
    const raw = storage.getItem(key);
    if (raw === null) return;
    storage.setItem(`${BACKUP_PREFIX}${now}`, raw);
    storage.removeItem(key);
  } catch (error) {
    console.warn('Không sao lưu được bản lưu cũ:', error);
  }
}
