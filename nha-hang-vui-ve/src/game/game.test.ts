import { describe, expect, it } from 'vitest';
import {
  buyItem,
  collectTable,
  fireStaff,
  hireStaff,
  relocateItem,
  sellItem,
  type ActionResult,
} from './actions';
import { MAX_CATCHUP_MS, PATIENCE_MS, START_COINS, STEP_MS } from './config';
import { advance, step, type GameEvent } from './engine';
import { DISHES, getDish } from './data';
import { BASE_GRID, findPath } from './grid';

const walk = (keys: string[]) => ({ ...BASE_GRID, blocked: new Set(keys) });
import { orderChances, pickOrder } from './orders';
import { pickupSpot } from './stations';
import { levelFromXp, xpForLevel } from './levels';
import { deserialize, exportSave } from './save';
import { GUEST_SAVE_KEY, loadGame } from './storage';
import { findItem, maxStaff, readyDishesAt, staffPrice, unreachableItems } from './selectors';
import { createInitialState, SAVE_VERSION, type Chef, type GameState } from './state';

const T0 = 1_000_000;
const rng = () => 0;

function unwrap(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

/** Chạy mô phỏng `ms` mili-giây, trả về state và các sự kiện. */
function run(state: GameState, ms: number): { state: GameState; events: readonly GameEvent[] } {
  return advance({ ...state, lastUpdatedAt: T0 }, T0 + ms, rng);
}

describe('tìm đường', () => {
  it('né vật cản và dừng cạnh đích', () => {
    const blocked = new Set(['1,0', '1,1']);
    const path = findPath(walk([...blocked]), { x: 0, y: 0 }, { x: 2, y: 0 }, 'adjacent');
    expect(path).not.toBeNull();
    expect(path!.some((p) => blocked.has(`${p.x},${p.y}`))).toBe(false);
    const end = path!.at(-1)!;
    expect(Math.abs(end.x - 2) + Math.abs(end.y - 0)).toBe(1);
  });

  it('chế độ enter đi vào được ô đích dù ô đó có đồ', () => {
    const path = findPath(walk(['2,0']), { x: 0, y: 0 }, { x: 2, y: 0 }, 'enter');
    expect(path?.at(-1)).toEqual({ x: 2, y: 0 });
  });

  it('trả về null khi bị chặn kín', () => {
    expect(findPath(walk(['1,0', '0,1']), { x: 0, y: 0 }, { x: 5, y: 5 }, 'enter')).toBeNull();
  });
});

describe('vòng chơi đầy đủ', () => {
  it('đầu bếp nấu, khách tới ăn, phục vụ dọn bàn và nhận tiền', () => {
    const { state, events } = run(createInitialState(T0), 3 * 60_000);
    const paid = events.filter((e) => e.kind === 'paid');
    expect(state.servedTotal).toBeGreaterThan(3);
    expect(paid.length).toBeGreaterThan(3);
    expect(state.coins).toBeGreaterThan(START_COINS);
    expect(state.xp).toBeGreaterThan(0);
  });

  it('khách nhận đúng món mình gọi: gọi → nấu tại bếp → phục vụ ra bếp lấy → bưng ra', () => {
    const start = createInitialState(T0);
    let state = start;
    let ordered: string | null = null;
    let cooked: string | null = null;
    let readyAt: number | null = null;
    // Chạy từng bước để quan sát một order đi qua đủ các khâu.
    for (let t = 0; t < 120_000 && state.servedTotal === 0; t += 1000) {
      state = advance(state, state.lastUpdatedAt + 1000, rng).state;
      const customer = state.customers[0];
      const job = Object.values(state.stoveJobs)[0];
      if (customer?.phase.kind === 'waiting') {
        ordered ??= customer.phase.dishId;
        if (customer.phase.readyAt !== null) readyAt ??= t;
      }
      if (job) cooked ??= job.dishId;
      if (customer?.phase.kind === 'eating') expect(customer.phase.dishId).toBe(ordered);
    }
    expect(ordered).not.toBeNull();
    expect(cooked).toBe(ordered);
    expect(readyAt).not.toBeNull();
    expect(state.servedTotal).toBeGreaterThan(0);
  });

  it('bếp không có đầu bếp vẫn nấu nhưng chậm gấp đôi', () => {
    const order = (base: GameState): GameState => ({
      ...base,
      spawnCooldownMs: 1e9, // không cho khách mới vào để đo chính xác
      customers: [
        { id: 'c50', avatar: '🧑', tableUid: 'i3', pos: { x: 3, y: 3 }, path: [], phase: { kind: 'waiting', dishId: 'trung-chien', patienceMs: 60_000, readyAt: null } },
      ],
    });
    const isReady = (state: GameState) => state.customers[0]?.phase.kind === 'waiting' && state.customers[0].phase.readyAt !== null;

    const staffed = order(createInitialState(T0)); // Trứng chiên: 5 giây
    expect(isReady(run(staffed, 4_500).state)).toBe(false);
    expect(isReady(run(staffed, 5_500).state)).toBe(true);

    const unstaffed = order(unwrap(fireStaff(createInitialState(T0), 's7'))); // 10 giây
    expect(isReady(run(unstaffed, 9_500).state)).toBe(false);
    expect(isReady(run(unstaffed, 10_500).state)).toBe(true);
  });

  it('không có phục vụ thì món nấu xong nằm trên bếp, khách chờ lâu bỏ về', () => {
    const start = unwrap(fireStaff(createInitialState(T0), 's8'));
    const { events } = run(start, PATIENCE_MS + 20_000);
    expect(events.some((e) => e.kind === 'angry')).toBe(true);
    expect(events.some((e) => e.kind === 'paid')).toBe(false);
  });

  it('người chơi tự dọn bàn và nhận tiền', () => {
    const start = { ...createInitialState(T0), bills: { i3: 12 } };
    const collected = unwrap(collectTable(start, 'i3'));
    expect(collected.coins).toBe(start.coins + 12);
    expect(collected.bills).toEqual({});
  });

  it('vắng mặt lâu chỉ mô phỏng tối đa MAX_CATCHUP_MS', () => {
    const start = createInitialState(T0);
    const now = T0 + 7 * 24 * 3600 * 1000;
    const { state } = advance(start, now, rng);
    expect(now - state.lastUpdatedAt).toBeLessThan(STEP_MS);
    expect(state.servedTotal).toBeLessThan(MAX_CATCHUP_MS / 1000);
  });

  it('step không lỗi với state rỗng đồ', () => {
    const empty = { ...createInitialState(T0), items: [] };
    const events: GameEvent[] = [];
    for (let i = 0; i < 100; i++) step(empty, STEP_MS, rng, events);
    expect(empty.customers).toHaveLength(0);
  });
});

describe('nhân viên', () => {
  it('giá thuê tăng dần và bị giới hạn theo cấp', () => {
    let state = { ...createInitialState(T0), coins: 100_000 };
    const firstPrice = staffPrice(state, 'waiter');
    state = unwrap(hireStaff(state, 'waiter'));
    expect(staffPrice(state, 'waiter')).toBeGreaterThan(firstPrice);
    while (state.staff.length < maxStaff(state)) state = unwrap(hireStaff(state, 'waiter'));
    expect(hireStaff(state, 'waiter').ok).toBe(false);
  });

  it('mỗi đầu bếp cần một bếp riêng', () => {
    let state = { ...createInitialState(T0), coins: 100_000 };
    expect(hireStaff(state, 'chef').ok).toBe(false); // 1 bếp, đã có 1 đầu bếp
    state = unwrap(buyItem(state, 'stove-gas', 3, 1));
    state = unwrap(hireStaff(state, 'chef'));
    expect(hireStaff(state, 'chef').ok).toBe(false); // hết bếp trống
    // Đầu bếp mới tự nhận bếp trống và đứng vào ô bếp đó.
    state = run(state, 10_000).state;
    const newChef = state.staff.filter((s): s is Chef => s.role === 'chef').at(-1)!;
    const stove = state.items.find((i) => i.uid === newChef.stationUid)!;
    expect(stove.defId).toBe('stove-gas');
    expect(stove.uid).not.toBe('i1');
    expect(newChef.pos).toEqual({ x: stove.x, y: stove.y });
  });

  it('đầu bếp luôn đứng trong ô bếp, phục vụ lấy món ở phía trước bếp', () => {
    let state = createInitialState(T0);
    const stove = findItem(state, 'i1')!;
    let pickups = 0;
    for (let i = 0; i < 1200; i++) {
      const before = state.staff.find((s) => s.role === 'waiter')!;
      state = advance(state, state.lastUpdatedAt + 100, rng).state;
      const chef = state.staff.find((s) => s.role === 'chef')!;
      expect(chef.pos).toEqual({ x: stove.x, y: stove.y });
      // Lúc phục vụ vừa lấy món (fetch → deliver) thì đang đứng ở ô phía trước bếp.
      const waiter = state.staff.find((s) => s.role === 'waiter')!;
      if (before.task?.kind === 'fetch' && waiter.task?.kind === 'deliver') {
        expect(waiter.pos).toEqual(pickupSpot(stove));
        pickups++;
      }
    }
    expect(pickups).toBeGreaterThan(0);
    expect(state.servedTotal).toBeGreaterThan(0);
  });

  it('nhân viên mới xuất hiện ở cửa', () => {
    const state = unwrap(hireStaff(createInitialState(T0), 'waiter'));
    expect(state.staff.at(-1)?.pos).toEqual({ x: 0, y: 6 });
  });
});

describe('đồ vật', () => {
  it('không đặt chồng, không chắn cửa', () => {
    const start = createInitialState(T0);
    expect(buyItem(start, 'table-wood', 3, 3).ok).toBe(false);
    expect(buyItem(start, 'table-wood', 0, 6).ok).toBe(false);
    expect(buyItem(start, 'table-wood', 1, 4).ok).toBe(true);
  });

  it('không bán bàn chưa dọn', () => {
    const start = { ...createInitialState(T0), bills: { i3: 5 } };
    expect(sellItem(start, 'i3').ok).toBe(false);
    expect(sellItem(start, 'i4').ok).toBe(true);
  });

  it('không bán bếp đang nấu hoặc còn món chờ lấy', () => {
    const start = createInitialState(T0);
    const customer = { id: 'c50', avatar: '🧑', tableUid: 'i3', pos: { x: 3, y: 3 }, path: [] };
    const cooking: GameState = {
      ...start,
      customers: [{ ...customer, phase: { kind: 'waiting', dishId: 'banh-mi', patienceMs: 30_000, readyAt: null } }],
      stoveJobs: { i1: { customerId: 'c50', dishId: 'banh-mi', remainingMs: 3000, totalMs: 7000 } },
    };
    expect(sellItem(cooking, 'i1').ok).toBe(false);

    const ready: GameState = {
      ...start,
      customers: [{ ...customer, phase: { kind: 'waiting', dishId: 'banh-mi', patienceMs: 30_000, readyAt: 'i1' } }],
    };
    expect(readyDishesAt(ready, 'i1')).toHaveLength(1);
    expect(sellItem(ready, 'i1').ok).toBe(false);
    // Bếp rảnh thì bán được, đầu bếp thành "chưa có bếp".
    expect(sellItem(start, 'i1').ok).toBe(true);
  });

});

describe('thực đơn và order', () => {
  it('thời gian nấu: món đầu 5 giây, mỗi hạng cao hơn thêm 2 giây', () => {
    expect(DISHES).toHaveLength(15);
    expect(DISHES.map((d) => d.cookSeconds)).toEqual(DISHES.map((_, tier) => 5 + 2 * tier));
    // Món đắt hơn nấu lâu hơn, mở khóa muộn hơn (hoặc bằng).
    for (let i = 1; i < DISHES.length; i++) {
      expect(DISHES[i]!.price).toBeGreaterThan(DISHES[i - 1]!.price);
      expect(DISHES[i]!.unlockLevel).toBeGreaterThanOrEqual(DISHES[i - 1]!.unlockLevel);
    }
  });

  it('chỉ gọi món đã mở khóa, tỉ lệ giảm dần theo hạng và cộng lại bằng 1', () => {
    const level1 = orderChances(0);
    expect(level1.map((c) => c.dish.id)).toEqual(['trung-chien', 'banh-mi']);

    const all = orderChances(xpForLevel(8));
    expect(all).toHaveLength(DISHES.length);
    for (let i = 1; i < all.length; i++) expect(all[i]!.chance).toBeLessThan(all[i - 1]!.chance);
    expect(all.reduce((sum, c) => sum + c.chance, 0)).toBeCloseTo(1);
    // 15 món: trọng số 15..1 trên tổng 120.
    expect(all[0]!.chance).toBeCloseTo(15 / 120);
    expect(all.at(-1)!.chance).toBeCloseTo(1 / 120);
  });

  it('chọn món theo đúng tỉ lệ', () => {
    // Cấp 3 mở 7 món, trọng số 7..1 trên 28: mốc cộng dồn 7, 13, 18, 22, 25, 27, 28.
    const xp = xpForLevel(3);
    expect(pickOrder(xp, () => 0).id).toBe('trung-chien');
    expect(pickOrder(xp, () => 0.3).id).toBe('banh-mi');
    expect(pickOrder(xp, () => 0.5).id).toBe('che-ba-mau');
    expect(pickOrder(xp, () => 0.7).id).toBe('goi-cuon');
    expect(pickOrder(xp, () => 0.8).id).toBe('com-tam');
    expect(pickOrder(xp, () => 0.9).id).toBe('banh-cuon');
    expect(pickOrder(xp, () => 0.999_999).id).toBe('pho-bo');
  });
});

function memoryStorage(initial: Record<string, string> = {}): Storage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, value),
  };
}

describe('sắp xếp đồ vật', () => {
  it('dời đồ sang ô trống', () => {
    const moved = unwrap(relocateItem(createInitialState(T0), 'i6', 8, 5));
    expect(findItem(moved, 'i6')).toMatchObject({ x: 8, y: 5 });
  });

  it('thả lên đồ khác thì hai món đổi chỗ', () => {
    const start = createInitialState(T0);
    const swapped = unwrap(relocateItem(start, 'i1', 3, 3)); // bếp (1,0) ↔ bàn (3,3)
    expect(findItem(swapped, 'i1')).toMatchObject({ x: 3, y: 3 });
    expect(findItem(swapped, 'i3')).toMatchObject({ x: 1, y: 0 });
    expect(swapped.items).toHaveLength(start.items.length);
  });

  it('không cho đặt lên cửa hay giữ nguyên chỗ cũ', () => {
    const start = createInitialState(T0);
    expect(relocateItem(start, 'i3', 0, 6).ok).toBe(false);
    expect(relocateItem(start, 'i3', 3, 3).ok).toBe(false);
    expect(relocateItem(start, 'không-có', 1, 1).ok).toBe(false);
  });

  it('khách đang ngồi đi theo bàn khi bàn bị dời', () => {
    const start = createInitialState(T0);
    const seated: GameState = {
      ...start,
      customers: [
        { id: 'c50', avatar: '🧑', tableUid: 'i3', pos: { x: 3, y: 3 }, path: [], phase: { kind: 'eating', dishId: 'trung-chien', remainingMs: 5000 } },
      ],
    };
    const moved = unwrap(relocateItem(seated, 'i3', 8, 5));
    expect(moved.customers[0]!.pos).toEqual({ x: 8, y: 5 });
  });

  it('khách đang đi vào bàn sẽ tìm đường mới tới chỗ mới', () => {
    const start = createInitialState(T0);
    const arriving: GameState = {
      ...start,
      customers: [
        { id: 'c50', avatar: '🧑', tableUid: 'i3', pos: { x: 0, y: 6 }, path: [{ x: 1, y: 6 }], phase: { kind: 'arriving' } },
      ],
    };
    const moved = unwrap(relocateItem(arriving, 'i3', 8, 5));
    expect(moved.customers[0]!.path.at(-1)).toEqual({ x: 8, y: 5 });
  });

  it('dời bếp thì đầu bếp đi vào ô bếp mới', () => {
    const moved = unwrap(relocateItem(createInitialState(T0), 'i1', 8, 2));
    const chef = moved.staff.find((s) => s.role === 'chef')!;
    expect(chef.path.at(-1)).toEqual({ x: 8, y: 2 });
  });

  it('bếp chỉ cần ô trống phía trước để lấy món', () => {
    const start = { ...createInitialState(T0), coins: 10_000 };
    expect(buyItem(start, 'stove-gas', 4, 0).ok).toBe(true); // sát tường được
    expect(buyItem(start, 'stove-gas', 4, 6).ok).toBe(false); // hàng cuối: không có chỗ phía trước
    expect(buyItem(start, 'stove-gas', 3, 2).ok).toBe(false); // phía trước là bàn (3,3)
    // Không đặt đồ chắn chỗ lấy món (1,1) của bếp (1,0).
    expect(buyItem(start, 'decor-plant', 1, 1).ok).toBe(false);
    expect(relocateItem(start, 'i6', 1, 1).ok).toBe(false);
  });

  it('dời bếp đang nấu: món vẫn nấu tiếp, đầu bếp đi theo', () => {
    const start = createInitialState(T0);
    const cooking: GameState = {
      ...start,
      spawnCooldownMs: 1e9,
      customers: [
        { id: 'c50', avatar: '🧑', tableUid: 'i3', pos: { x: 3, y: 3 }, path: [], phase: { kind: 'waiting', dishId: 'lau-thai', patienceMs: 60_000, readyAt: null } },
      ],
      stoveJobs: { i1: { customerId: 'c50', dishId: 'lau-thai', remainingMs: 17_000, totalMs: 17_000 } },
    };
    const moved = unwrap(relocateItem(cooking, 'i1', 8, 2));
    expect(moved.stoveJobs.i1).toBeDefined();
    const { state } = run(moved, 8_000);
    const chef = state.staff.find((s) => s.role === 'chef')!;
    expect(chef.pos).toEqual({ x: 8, y: 2 });
    const job = state.stoveJobs.i1!;
    // Lúc đầu bếp đang đi, bếp vẫn nấu (chậm gấp đôi), tới nơi thì nấu tốc độ thường.
    expect(job.remainingMs).toBeLessThan(17_000 - 4_000);
    expect(job.remainingMs).toBeGreaterThan(17_000 - 8_000);
  });

  it('phát hiện đồ bị chặn lối đi', () => {
    let state = { ...createInitialState(T0), coins: 10_000 };
    expect(unreachableItems(state).size).toBe(0);
    // Bao quanh chỗ lấy món (1,1) của bếp (1,0): phục vụ không tới lấy món được.
    state = unwrap(buyItem(state, 'decor-plant', 0, 1));
    state = unwrap(buyItem(state, 'decor-plant', 2, 1));
    state = unwrap(buyItem(state, 'decor-plant', 1, 2));
    expect(unreachableItems(state)).toEqual(new Set(['i1']));
  });
});

describe('lưu game', () => {
  it('lưu rồi đọc lại giữ nguyên dữ liệu đang chạy', () => {
    const { state } = run(createInitialState(T0), 45_000);
    expect(deserialize(JSON.stringify(state), T0 + 45_000)).toEqual(state);
  });

  it('xuất file rồi nhập lại được', () => {
    const { state } = run(createInitialState(T0), 20_000);
    expect(deserialize(exportSave(state), T0 + 20_000)).toEqual(state);
  });

  it('nâng cấp bản lưu v1, giữ xu, XP, đồ đạc', () => {
    const v1 = {
      version: 1,
      coins: 777,
      xp: 160,
      items: [
        { uid: 'i1', defId: 'stove-gas', x: 0, y: 0 },
        { uid: 'i2', defId: 'table-wood', x: 3, y: 2 },
        { uid: 'i9', defId: 'decor-aquarium', x: 7, y: 5 },
      ],
      stoveJobs: { i1: { dishId: 'banh-mi', startedAt: 0, readyAt: 1 } },
      counter: { 'trung-chien': 3 },
      customers: [],
      dirtyTables: ['i2'],
      nextCustomerAt: 0,
      nextUid: 10,
      servedTotal: 42,
    };
    const state = deserialize(JSON.stringify(v1), T0);
    expect(state).not.toBeNull();
    expect(state!.coins).toBe(777);
    expect(state!.xp).toBe(160);
    expect(state!.servedTotal).toBe(42);
    expect(state!.items.some((i) => i.defId === 'decor-aquarium')).toBe(true);
    // v1 không có nhân viên: được tặng bộ nhân sự khởi đầu.
    expect(state!.staff.map((s) => s.role).sort()).toEqual(['chef', 'waiter']);
    // uid mới không trùng uid cũ.
    const ids = [...state!.items.map((i) => i.uid), ...state!.staff.map((s) => s.id)];
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('nâng cấp bản lưu v2 (nấu sẵn) sang nấu theo order', () => {
    const base = createInitialState(T0);
    const v2 = {
      ...base,
      version: 2,
      coins: 888,
      stoveRecipes: { i1: 'pho-bo' },
      counter: { 'pho-bo': 7 },
      bills: { i3: 14 },
      customers: [{ id: 'c90', avatar: '🧑', tableUid: 'i4', pos: { x: 5, y: 3 }, path: [], phase: { kind: 'waiting', dishId: 'pho-bo', patienceMs: 9000 } }],
      staff: base.staff.map((s) => (s.role === 'chef' ? { ...s, task: { kind: 'to-counter', dishId: 'pho-bo', servings: 10 } } : s)),
    };
    const state = deserialize(JSON.stringify(v2), T0)!;
    expect(state.version).toBe(SAVE_VERSION);
    expect(state.coins).toBe(888);
    expect(state.bills).toEqual({ i3: 14 });
    expect(state.customers).toEqual([]);
    expect(state.staff.every((s) => s.role === 'chef' || s.task === null)).toBe(true);
    expect('stoveRecipes' in state).toBe(false);
    expect('counter' in state).toBe(false);
  });

  it('nâng cấp bản lưu v3: bỏ quầy (hoàn đủ tiền), đầu bếp tự nhận bếp', () => {
    const base = createInitialState(T0);
    const v3 = {
      ...base,
      version: 3,
      coins: 100,
      items: [
        ...base.items,
        { uid: 'i20', defId: 'counter-wood', x: 4, y: 0 },
        { uid: 'i21', defId: 'counter-glass', x: 5, y: 0 },
      ],
      staff: base.staff.map(({ role, id, name, pos }) => ({ id, name, pos, path: [], role, task: null })),
      customers: [{ id: 'c90', avatar: '🧑', tableUid: 'i4', pos: { x: 5, y: 3 }, path: [], phase: { kind: 'waiting', dishId: 'banh-mi', patienceMs: 9000, ready: true } }],
    };
    const state = deserialize(JSON.stringify(v3), T0)!;
    expect(state.version).toBe(SAVE_VERSION);
    expect(state.coins).toBe(100 + 150 + 500);
    expect(state.items.some((i) => i.uid === 'i20' || i.uid === 'i21')).toBe(false);
    expect(state.customers).toEqual([]);
    const chef = state.staff.find((s): s is Chef => s.role === 'chef')!;
    expect(chef.stationUid).toBeNull();
    // Chạy tiếp một chút: đầu bếp nhận bếp trống duy nhất.
    const after = run(state, 2000).state.staff.find((s): s is Chef => s.role === 'chef')!;
    expect(after.stationUid).toBe('i1');
  });

  it('bếp không còn chỗ lấy món phía trước được tự dời tới chỗ hợp lệ gần nhất', () => {
    const base = createInitialState(T0);
    const old = {
      ...base,
      items: [
        ...base.items,
        { uid: 'i30', defId: 'stove-gas', x: 4, y: 6 }, // hàng cuối: không có ô phía trước
        { uid: 'i31', defId: 'stove-gas', x: 6, y: 6 },
      ],
    };
    const state = deserialize(JSON.stringify(old), T0)!;
    expect(findItem(state, 'i1')).toMatchObject({ x: 1, y: 0 }); // bếp hợp lệ giữ nguyên
    for (const uid of ['i30', 'i31']) {
      const stove = findItem(state, uid)!;
      expect(stove.y).toBe(5);
    }
    expect(unreachableItems(state).size).toBe(0);
  });

  it('sửa phần lỗi thay vì bỏ cả bản lưu', () => {
    const state = createInitialState(T0);
    const broken = {
      ...state,
      bills: { i1: 5, i3: 9 },
      customers: [{ id: 'c99', tableUid: 'không-có', phase: { kind: 'arriving' }, pos: { x: 0, y: 0 }, path: [] }],
      staff: [{ ...state.staff[0], stationUid: 'không-có' }, { ...state.staff[1], role: 'boss' }],
    };
    const repaired = deserialize(JSON.stringify(broken), T0);
    expect(repaired).not.toBeNull();
    expect(repaired!.coins).toBe(state.coins);
    expect(repaired!.bills).toEqual({ i3: 9 });
    expect(repaired!.customers).toEqual([]);
    expect(repaired!.staff).toHaveLength(1);
    expect((repaired!.staff[0] as Chef).stationUid).toBeNull();
  });

  it('nâng cấp v4: món đầu bếp đang nấu chuyển sang bếp, thời gian cũ được rút về hiện tại', () => {
    const state = createInitialState(T0);
    const v4 = {
      ...state,
      version: 4,
      stoveJobs: undefined,
      customers: [
        { id: 'c50', avatar: '🧑', tableUid: 'i3', pos: { x: 3, y: 3 }, path: [], phase: { kind: 'waiting', dishId: 'pho-bo', patienceMs: 30_000, readyAt: null } },
      ],
      staff: state.staff.map((s) =>
        s.role === 'chef'
          ? { ...s, task: { kind: 'cooking', customerId: 'c50', dishId: 'pho-bo', remainingMs: 250_000, totalMs: 300_000 } }
          : s,
      ),
    };
    const loaded = deserialize(JSON.stringify(v4), T0)!;
    const phoMs = getDish('pho-bo').cookSeconds * 1000;
    expect(loaded.stoveJobs.i1).toEqual({ customerId: 'c50', dishId: 'pho-bo', totalMs: phoMs, remainingMs: phoMs });
    expect('task' in loaded.staff.find((s) => s.role === 'chef')!).toBe(false);
  });

  it('chỉ từ chối khi mất dữ liệu cốt lõi', () => {
    expect(deserialize('not json')).toBeNull();
    expect(deserialize('{"version":2}')).toBeNull();
    expect(deserialize('{"version":99,"coins":1,"xp":1,"items":[]}')).toBeNull();
  });

  it('bản lưu hỏng được sao lưu riêng trước khi mở nhà hàng mới', () => {
    const storage = memoryStorage({ 'nha-hang-vui-ve:save': '{hỏng' });
    const result = loadGame(storage, GUEST_SAVE_KEY, T0);
    expect(result.kind).toBe('corrupt');
    expect(storage.data.get(`nha-hang-vui-ve:backup:${T0}`)).toBe('{hỏng');
  });

  it('đọc bản lưu bình thường', () => {
    const state = createInitialState(T0);
    const storage = memoryStorage({ 'nha-hang-vui-ve:save': JSON.stringify(state) });
    expect(loadGame(storage, GUEST_SAVE_KEY, T0)).toEqual({ kind: 'loaded', state });
  });
});

describe('cấp độ', () => {
  it('tính cấp từ XP', () => {
    expect(levelFromXp(0)).toBe(1);
    expect(levelFromXp(xpForLevel(2) - 1)).toBe(1);
    expect(levelFromXp(xpForLevel(6))).toBe(6);
  });
});
