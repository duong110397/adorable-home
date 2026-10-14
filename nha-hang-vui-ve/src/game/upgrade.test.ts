import { describe, expect, it } from 'vitest';
import { buyItem, upgradeCost, upgradeItem, type ActionResult } from './actions';
import { getDish, getItemDef, upgradesFor } from './data';
import { advance } from './engine';
import { findItem } from './selectors';
import { customerPayment } from './sim/common';
import { createInitialState, type GameState } from './state';

const T0 = 1_000_000;
const rich = (): GameState => ({ ...createInitialState(T0), coins: 100_000, xp: 100_000 });

function unwrap(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

describe('thay thế bằng đồ cao cấp hơn', () => {
  it('chỉ liệt kê đồ cùng loại, hạng cao hơn', () => {
    expect(upgradesFor('table-wood').map((d) => d.id)).toEqual(['table-bamboo', 'table-marble', 'table-royal', 'table-gold']);
    expect(upgradesFor('table-marble').map((d) => d.id)).toEqual(['table-royal', 'table-gold']);
    expect(upgradesFor('table-gold')).toEqual([]);
    expect(upgradesFor('stove-gas').map((d) => d.id)).toEqual(['stove-pro', 'stove-induction']);
    expect(upgradesFor('decor-plant')).toEqual([]);
  });

  it('nâng cấp tại chỗ, giữ uid, trừ tiền đã trừ phần thu lại của đồ cũ', () => {
    const start = rich();
    const upgraded = unwrap(upgradeItem(start, 'i3', 'table-marble'));
    const table = findItem(upgraded, 'i3')!;
    expect(table).toMatchObject({ uid: 'i3', defId: 'table-marble', x: 3, y: 3 });
    expect(upgraded.coins).toBe(start.coins - upgradeCost(getItemDef('table-wood'), getItemDef('table-marble')));
    expect(upgradeCost(getItemDef('table-wood'), getItemDef('table-marble'))).toBe(300 - 25);
  });

  it('không cho hạ cấp, ngang cấp, khác loại', () => {
    const marble = unwrap(upgradeItem(rich(), 'i3', 'table-marble'));
    expect(upgradeItem(marble, 'i3', 'table-wood').ok).toBe(false);
    expect(upgradeItem(marble, 'i3', 'table-marble').ok).toBe(false);
    expect(upgradeItem(marble, 'i3', 'stove-pro').ok).toBe(false);
    expect(upgradeItem(marble, 'i6', 'decor-piano').ok).toBe(false); // đồ trang trí không nâng cấp
  });

  it('khóa theo cấp và theo tiền', () => {
    const poor = { ...createInitialState(T0), coins: 100 };
    expect(upgradeItem(poor, 'i3', 'table-bamboo').ok).toBe(false); // bàn tre cần cấp 2
    expect(upgradeItem({ ...poor, xp: 10_000 }, 'i3', 'table-gold').ok).toBe(false); // thiếu xu
  });

  it('khách đang ngồi, món đang nấu không bị ảnh hưởng khi nâng cấp', () => {
    const start = rich();
    const busy: GameState = {
      ...start,
      spawnCooldownMs: 1e9,
      customers: [
        { id: 'c50', avatar: '🧑', tableUid: 'i3', pos: { x: 3, y: 3 }, path: [], phase: { kind: 'waiting', dishId: 'pho-bo', patienceMs: 60_000, readyAt: null } },
      ],
      stoveJobs: { i1: { customerId: 'c50', dishId: 'pho-bo', remainingMs: 5000, totalMs: 17_000 } },
    };
    const upgraded = unwrap(upgradeItem(unwrap(upgradeItem(busy, 'i3', 'table-royal')), 'i1', 'stove-induction'));
    expect(upgraded.customers[0]!.tableUid).toBe('i3');
    expect(upgraded.stoveJobs.i1).toBeDefined();
    const after = advance({ ...upgraded, lastUpdatedAt: T0 }, T0 + 60_000, () => 0.5).state;
    expect(after.servedTotal).toBe(1);
  });
});

describe('bàn sang trọng', () => {
  it('khách ngồi bàn càng sang trả càng nhiều', () => {
    const dish = getDish('lau-thai');
    expect(customerPayment(dish, 0, 0)).toBe(dish.price);
    expect(customerPayment(dish, 0, 0.35)).toBe(Math.round(dish.price * 1.35));
  });

  it('tiền khách để lại có cộng thêm theo hạng bàn', () => {
    const run = (table: 'table-wood' | 'table-gold') => {
      let state = rich();
      state = { ...state, items: state.items.filter((i) => !i.defId.startsWith('table')) };
      state = unwrap(buyItem(state, table, 5, 3));
      const uid = state.items.at(-1)!.uid;
      const seated: GameState = {
        ...state,
        spawnCooldownMs: 1e9,
        customers: [
          { id: 'c70', avatar: '🧑', tableUid: uid, pos: { x: 5, y: 3 }, path: [], phase: { kind: 'eating', dishId: 'lau-thai', remainingMs: 100 } },
        ],
      };
      return advance({ ...seated, lastUpdatedAt: T0 }, T0 + 500, () => 0.9).state.bills[uid];
    };
    const wood = run('table-wood')!;
    const gold = run('table-gold')!;
    expect(gold).toBeGreaterThan(wood);
  });
});
