import { describe, expect, it } from 'vitest';
import {
  buyExterior,
  buyItem,
  canExpand,
  expandRestaurant,
  expansionCost,
  moveExterior,
  sellExterior,
  type ActionResult,
} from './actions';
import { advance } from './engine';
import { BASE_GRID, doorOf, MAX_GRID } from './grid';
import { deserialize } from './save';
import { totalBeauty } from './selectors';
import { createInitialState, type GameState } from './state';

const T0 = 1_000_000;
const rich = (): GameState => ({ ...createInitialState(T0), coins: 1_000_000, xp: 10_000 });

function unwrap(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

describe('mở rộng nhà hàng', () => {
  it('thêm cột (ngang) và hàng (dọc), trừ tiền, giá tăng dần', () => {
    const start = rich();
    const first = expansionCost(start.size);
    const wider = unwrap(expandRestaurant(start, 'width'));
    expect(wider.size).toEqual({ width: 11, height: 7 });
    expect(wider.coins).toBe(start.coins - first);
    expect(expansionCost(wider.size)).toBeGreaterThan(first);

    const deeper = unwrap(expandRestaurant(wider, 'height'));
    expect(deeper.size).toEqual({ width: 11, height: 8 });
  });

  it('mở rộng dọc thì cửa dời xuống hàng mới, đồ đạc giữ nguyên', () => {
    const start = rich();
    const deeper = unwrap(expandRestaurant(start, 'height'));
    expect(doorOf(deeper.size)).toEqual({ x: 0, y: 7 });
    expect(deeper.items).toEqual(start.items);
    // Ô cửa cũ giờ đặt đồ được, ô cửa mới thì không.
    expect(buyItem(deeper, 'decor-plant', 0, 6).ok).toBe(true);
    expect(buyItem(deeper, 'decor-plant', 0, 7).ok).toBe(false);
  });

  it('đồ đặt được ở cột/hàng mới', () => {
    const wider = unwrap(expandRestaurant(rich(), 'width'));
    expect(buyItem(wider, 'table-wood', 10, 3).ok).toBe(true);
    expect(buyItem(rich(), 'table-wood', 10, 3).ok).toBe(false);
  });

  it('không vượt kích thước tối đa, không đủ tiền thì không mở rộng', () => {
    let state = rich();
    while (canExpand(state.size, 'width')) state = unwrap(expandRestaurant(state, 'width'));
    expect(state.size.width).toBe(MAX_GRID.width);
    expect(expandRestaurant(state, 'width').ok).toBe(false);
    expect(expandRestaurant({ ...createInitialState(T0), coins: 10 }, 'height').ok).toBe(false);
  });

  it('khách và nhân viên vẫn làm việc bình thường sau khi mở rộng', () => {
    const deeper = unwrap(expandRestaurant(unwrap(expandRestaurant(rich(), 'height')), 'width'));
    const { state } = advance({ ...deeper, lastUpdatedAt: T0 }, T0 + 120_000, () => 0.3);
    expect(state.servedTotal).toBeGreaterThan(0);
  });
});

describe('trang trí ngoại thất', () => {
  it('mua đặt đúng khu, cộng độ đẹp', () => {
    const start = rich();
    const withLantern = unwrap(buyExterior(start, 'ext-lantern', 3));
    expect(withLantern.exterior).toHaveLength(1);
    expect(totalBeauty(withLantern)).toBe(totalBeauty(start) + 2);
    expect(withLantern.coins).toBe(start.coins - 60);
  });

  it('không đặt chồng, không chắn lối vào cửa, không đặt ngoài mặt tiền', () => {
    const state = unwrap(buyExterior(rich(), 'ext-potted-tree', 2));
    expect(buyExterior(state, 'ext-menu-board', 2).ok).toBe(false); // trùng ô vỉa hè
    expect(buyExterior(state, 'ext-lantern', 2).ok).toBe(true); // tường là khu khác
    expect(buyExterior(state, 'ext-menu-board', 0).ok).toBe(false); // trước cửa
    expect(buyExterior(state, 'ext-lantern', 0).ok).toBe(true); // tường trên cửa được
    expect(buyExterior(state, 'ext-lantern', BASE_GRID.width).ok).toBe(false);
  });

  it('mặt tiền dài ra khi mở rộng ngang', () => {
    const wider = unwrap(expandRestaurant(rich(), 'width'));
    expect(buyExterior(wider, 'ext-lantern', 10).ok).toBe(true);
  });

  it('khóa theo cấp', () => {
    expect(buyExterior({ ...createInitialState(T0), coins: 10_000 }, 'ext-golden-cat', 3).ok).toBe(false);
  });

  it('dời sang ô trống hoặc đổi chỗ, bán hoàn nửa tiền', () => {
    let state = unwrap(buyExterior(rich(), 'ext-potted-tree', 2));
    state = unwrap(buyExterior(state, 'ext-bicycle', 5));
    const tree = state.exterior[0]!.uid;
    const bike = state.exterior[1]!.uid;
    state = unwrap(moveExterior(state, tree, 5));
    expect(state.exterior.find((e) => e.uid === tree)?.slot).toBe(5);
    expect(state.exterior.find((e) => e.uid === bike)?.slot).toBe(2);
    expect(moveExterior(state, tree, 0).ok).toBe(false);

    const before = state.coins;
    state = unwrap(sellExterior(state, bike));
    expect(state.coins).toBe(before + 90);
    expect(state.exterior).toHaveLength(1);
  });
});

describe('lưu kích thước và ngoại thất', () => {
  it('lưu rồi đọc lại giữ nguyên', () => {
    let state = unwrap(expandRestaurant(rich(), 'width'));
    state = unwrap(buyExterior(state, 'ext-fountain', 10));
    expect(deserialize(JSON.stringify(state), T0)).toEqual(state);
  });

  it('bản v7 (chưa có kích thước, ngoại thất) dùng mặc định', () => {
    const { size: _size, exterior: _exterior, ...rest } = createInitialState(T0);
    const state = deserialize(JSON.stringify({ ...rest, version: 7 }), T0)!;
    expect(state.size).toEqual(BASE_GRID);
    expect(state.exterior).toEqual([]);
  });

  it('kích thước lạ được kẹp trong giới hạn, đồ ngoài sàn bị bỏ', () => {
    const base = createInitialState(T0);
    const weird = {
      ...base,
      size: { width: 99, height: 2 },
      items: [...base.items, { uid: 'i90', defId: 'decor-plant', x: 15, y: 0 }, { uid: 'i91', defId: 'decor-plant', x: 20, y: 0 }],
      exterior: [
        { uid: 'e1', defId: 'ext-lantern', slot: 15 },
        { uid: 'e2', defId: 'ext-lantern', slot: 15 }, // trùng ô
        { uid: 'e3', defId: 'ext-menu-board', slot: 0 }, // trước cửa
        { uid: 'e4', defId: 'không-có', slot: 3 },
      ],
    };
    const state = deserialize(JSON.stringify(weird), T0)!;
    expect(state.size).toEqual({ width: MAX_GRID.width, height: BASE_GRID.height });
    expect(state.items.some((i) => i.uid === 'i90')).toBe(true);
    expect(state.items.some((i) => i.uid === 'i91')).toBe(false);
    expect(state.exterior.map((e) => e.uid)).toEqual(['e1']);
  });
});
