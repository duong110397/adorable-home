import { describe, expect, it } from 'vitest';
import { createInitialState } from './game/state';
import { chooseStartingProgress } from './progress';

const T0 = 1_000_000;
const withCoins = (coins: number, lastUpdatedAt: number) => ({ ...createInitialState(T0), coins, lastUpdatedAt });

describe('chọn tiến trình khi đăng nhập', () => {
  it('ưu tiên bản trên server', () => {
    const cloud = { state: withCoins(500, T0 + 100), revision: 7, updatedAt: T0 };
    const result = chooseStartingProgress({ cloud, localBackup: withCoins(10, T0), guest: withCoins(1, T0), now: T0 + 200 });
    expect(result.state.coins).toBe(500);
    expect(result.revision).toBe(7);
    expect(result.needsUpload).toBe(false);
  });

  it('dùng bản dự phòng trên máy nếu mới hơn server (lần trước chưa kịp đồng bộ)', () => {
    const cloud = { state: withCoins(500, T0), revision: 7, updatedAt: T0 };
    const result = chooseStartingProgress({ cloud, localBackup: withCoins(650, T0 + 100), guest: null, now: T0 + 200 });
    expect(result.state.coins).toBe(650);
    expect(result.revision).toBe(7);
    expect(result.needsUpload).toBe(true);
  });

  it('tài khoản mới nhận nhà hàng đang chơi trên máy (chưa đăng nhập)', () => {
    const result = chooseStartingProgress({ cloud: null, localBackup: null, guest: withCoins(321, T0), now: T0 });
    expect(result.state.coins).toBe(321);
    expect(result.adoptedGuestSave).toBe(true);
    expect(result.needsUpload).toBe(true);
  });

  it('không có gì thì mở nhà hàng mới', () => {
    const result = chooseStartingProgress({ cloud: null, localBackup: null, guest: null, now: T0 });
    expect(result.state).toEqual(createInitialState(T0));
    expect(result.revision).toBe(0);
  });

  it('bản trên server hỏng vẫn giữ revision để ghi đè được', () => {
    const cloud = { state: { rác: true }, revision: 3, updatedAt: T0 };
    const result = chooseStartingProgress({ cloud, localBackup: null, guest: null, now: T0 });
    expect(result.revision).toBe(3);
    expect(result.needsUpload).toBe(true);
  });
});
