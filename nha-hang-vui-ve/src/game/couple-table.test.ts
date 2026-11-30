import { describe, expect, it } from 'vitest';
import { buyItem, collectTable, relocateItem, rotateItem, upgradeItem, type ActionResult } from './actions';
import { upgradesFor } from './data';
import { advance } from './engine';
import { itemTiles } from './footprint';
import { parseGameState } from './save';
import { blockedTiles, itemAt } from './selectors';
import { createInitialState, type GameState } from './state';

const T0 = 1_000_000;

function unwrap(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

/** Nhà hàng mặc định nhưng bỏ các bàn đơn, chỉ để lại bếp; nhiều xu, cấp cao. */
function emptyRoom(): GameState {
  const start = createInitialState(T0);
  return { ...start, coins: 1_000_000, xp: 1_000_000, items: start.items.filter((i) => !i.defId.startsWith('table')) };
}

const couple = (state: GameState) => state.items.find((i) => i.defId === 'table-couple')!;

describe('bàn đôi: chiếm 2 ô', () => {
  it('đặt ngang sang phải, chiếm cả 2 ô, chặn đường đi cả 2 ô', () => {
    const state = unwrap(buyItem(emptyRoom(), 'table-couple', 3, 3));
    const table = couple(state);
    expect(itemTiles(table)).toEqual([
      { x: 3, y: 3 },
      { x: 4, y: 3 },
    ]);
    expect(itemAt(state, 4, 3)?.uid).toBe(table.uid);
    expect(blockedTiles(state).blocked.has('4,3')).toBe(true);
  });

  it('sát tường phải thì tự xoay cho vừa; không đủ 2 ô trống thì không đặt được', () => {
    const room = emptyRoom();
    const right = unwrap(buyItem(room, 'table-couple', room.size.width - 1, 3));
    expect(itemTiles(couple(right)).every((p) => p.x < room.size.width)).toBe(true);
    expect(couple(right).rotation).toBeDefined();

    // Ô (5,3) bị bao kín 4 phía bởi đồ khác: không hướng nào vừa.
    let boxed = room;
    for (const [x, y] of [
      [4, 3],
      [6, 3],
      [5, 2],
      [5, 4],
    ] as const) {
      boxed = unwrap(buyItem(boxed, 'decor-plant', x, y));
    }
    expect(buyItem(boxed, 'table-couple', 5, 3).ok).toBe(false);
    // Không đặt đồ 1 ô lên ô thứ hai của bàn đôi.
    expect(buyItem(right, 'decor-plant', itemTiles(couple(right))[1]!.x, itemTiles(couple(right))[1]!.y).ok).toBe(false);
  });

  it('xoay quanh ô gốc, bị chặn thì bỏ qua hướng đó; dời tới chỗ mới không đổi chỗ với đồ khác', () => {
    let state = unwrap(buyItem(emptyRoom(), 'table-couple', 3, 3));
    state = unwrap(rotateItem(state, couple(state).uid));
    expect(itemTiles(couple(state))[1]).toEqual({ x: 3, y: 4 });

    state = unwrap(buyItem(state, 'decor-plant', 2, 3));
    // Hướng kế (sang trái) bị chậu cây chặn: nhảy sang hướng sau đó (lên trên).
    state = unwrap(rotateItem(state, couple(state).uid));
    expect(itemTiles(couple(state))[1]).toEqual({ x: 3, y: 2 });

    const plant = state.items.find((i) => i.defId === 'decor-plant' && i.x === 2)!;
    expect(relocateItem(state, couple(state).uid, 2, 3).ok).toBe(false);
    const moved = unwrap(relocateItem(state, couple(state).uid, 6, 4));
    expect(couple(moved)).toMatchObject({ x: 6, y: 4 });
    expect(moved.items.find((i) => i.uid === plant.uid)).toMatchObject({ x: 2, y: 3 });
  });

  it('không nâng cấp bàn đơn thành bàn đôi và ngược lại', () => {
    expect(upgradesFor('table-wood').some((d) => d.id === 'table-couple')).toBe(false);
    expect(upgradesFor('table-couple')).toEqual([]);
    const state = unwrap(buyItem(createInitialState(T0), 'table-wood', 3, 5));
    expect(upgradeItem({ ...state, coins: 1e6, xp: 1e6 }, 'i3', 'table-couple').ok).toBe(false);
  });
});

describe('bàn đôi: đón cặp đôi', () => {
  it('2 khách vào cùng lúc, mỗi người một ghế, tiền cộng dồn, dọn bàn khi cả hai đã đi', () => {
    let state = unwrap(buyItem(emptyRoom(), 'table-couple', 3, 3));
    state = { ...state, spawnCooldownMs: 0 };
    state = advance(state, T0 + 100, () => 0.5).state;
    const table = couple(state);
    const guests = state.customers.filter((c) => c.tableUid === table.uid);
    expect(guests).toHaveLength(2);
    expect(guests.map((c) => c.seat ?? 0).sort()).toEqual([0, 1]);

    // Cho cả hai ngồi ăn ngay tại ghế của mình, một người ăn xong trước.
    const [first, second] = guests;
    for (const [c, ms] of [
      [first!, 100],
      [second!, 30_000],
    ] as const) {
      c.pos = itemTiles(table)[c.seat ?? 0]!;
      c.path = [];
      c.phase = { kind: 'eating', dishId: 'trung-chien', remainingMs: ms };
    }
    // Không có phục vụ để tự dọn bàn: kiểm tra tiền trên bàn.
    state.spawnCooldownMs = 1e9;
    state.staff = [];
    state = advance(state, T0 + 1_000, () => 0.5).state;
    const firstBill = state.bills[table.uid]!;
    expect(firstBill).toBeGreaterThan(0);
    // Còn một người đang ăn: chưa dọn được.
    expect(collectTable(state, table.uid).ok).toBe(false);

    state = advance(state, T0 + 40_000, () => 0.5).state;
    expect(state.bills[table.uid]).toBe(firstBill * 2);
    const cleaned = unwrap(collectTable(state, table.uid));
    expect(cleaned.coins).toBe(state.coins + firstBill * 2);
  });

  it('lưu rồi đọc lại giữ bàn đôi, hướng xoay và chỗ ngồi của khách', () => {
    let state = unwrap(buyItem(emptyRoom(), 'table-couple', 3, 3));
    state = unwrap(rotateItem(state, couple(state).uid));
    state = advance({ ...state, spawnCooldownMs: 0 }, T0 + 100, () => 0.5).state;
    const restored = parseGameState(JSON.parse(JSON.stringify(state)), T0 + 100)!;
    expect(couple(restored)).toEqual(couple(state));
    expect(restored.customers.map((c) => c.seat ?? 0).sort()).toEqual([0, 1]);
  });
});
