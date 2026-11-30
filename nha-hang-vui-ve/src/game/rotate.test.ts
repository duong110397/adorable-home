import { describe, expect, it } from 'vitest';
import { rotateItem, upgradeItem, type ActionResult } from './actions';
import { parseGameState } from './save';
import { findItem } from './selectors';
import { createInitialState, type GameState } from './state';

const T0 = 1_000_000;
const rich = (): GameState => ({ ...createInitialState(T0), coins: 100_000, xp: 100_000 });

function unwrap(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

describe('xoay bàn / đồ trang trí', () => {
  it('xoay 90° mỗi lần, đủ 4 lần thì về hướng ban đầu (không lưu trường thừa)', () => {
    let state = rich();
    const seen: unknown[] = [];
    for (let i = 0; i < 4; i++) {
      state = unwrap(rotateItem(state, 'i3'));
      seen.push(findItem(state, 'i3')?.rotation);
    }
    expect(seen).toEqual([1, 2, 3, undefined]);
    expect('rotation' in findItem(state, 'i3')!).toBe(false);
  });

  it('không đổi vị trí và không sửa state cũ', () => {
    const start = rich();
    const rotated = unwrap(rotateItem(start, 'i3'));
    expect(findItem(rotated, 'i3')).toMatchObject({ x: 3, y: 3, rotation: 1 });
    expect(findItem(start, 'i3')?.rotation).toBeUndefined();
  });

  it('bếp không xoay được; đồ trang trí xoay được', () => {
    const start = rich();
    expect(rotateItem(start, 'i1').ok).toBe(false);
    expect(rotateItem(start, 'i6').ok).toBe(true);
    expect(rotateItem(start, 'khong-co').ok).toBe(false);
  });

  it('nâng cấp bàn giữ nguyên hướng xoay', () => {
    const rotated = unwrap(rotateItem(unwrap(rotateItem(rich(), 'i3')), 'i3'));
    const upgraded = unwrap(upgradeItem(rotated, 'i3', 'table-marble'));
    expect(findItem(upgraded, 'i3')).toMatchObject({ defId: 'table-marble', rotation: 2 });
  });

  it('lưu/đọc giữ hướng xoay; giá trị sai hoặc xoay bếp thì bỏ qua', () => {
    const rotated = unwrap(rotateItem(rich(), 'i3'));
    const loaded = parseGameState(JSON.parse(JSON.stringify(rotated)), T0);
    expect(findItem(loaded!, 'i3')?.rotation).toBe(1);

    const raw = JSON.parse(JSON.stringify(rich())) as { items: Array<Record<string, unknown>> };
    for (const item of raw.items) {
      if (item.uid === 'i3') item.rotation = 7;
      if (item.uid === 'i1') item.rotation = 2;
    }
    const repaired = parseGameState(raw, T0)!;
    expect(findItem(repaired, 'i3')?.rotation).toBeUndefined();
    expect(findItem(repaired, 'i1')?.rotation).toBeUndefined();
  });
});
