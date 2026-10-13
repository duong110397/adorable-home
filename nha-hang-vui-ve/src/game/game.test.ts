import { describe, expect, it } from 'vitest';
import {
  buyItem,
  collectTable,
  fireStaff,
  hireStaff,
  sellItem,
  setStoveRecipe,
  type ActionResult,
} from './actions';
import { MAX_CATCHUP_MS, PATIENCE_MS, START_COINS, STEP_MS } from './config';
import { advance, step, type GameEvent } from './engine';
import { findPath } from './grid';
import { levelFromXp, xpForLevel } from './levels';
import { deserialize, exportSave } from './save';
import { GUEST_SAVE_KEY, loadGame } from './storage';
import { maxStaff, staffPrice } from './selectors';
import { createInitialState, type GameState } from './state';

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
    const path = findPath(blocked, { x: 0, y: 0 }, { x: 2, y: 0 }, 'adjacent');
    expect(path).not.toBeNull();
    expect(path!.some((p) => blocked.has(`${p.x},${p.y}`))).toBe(false);
    const end = path!.at(-1)!;
    expect(Math.abs(end.x - 2) + Math.abs(end.y - 0)).toBe(1);
  });

  it('chế độ enter đi vào được ô đích dù ô đó có đồ', () => {
    const path = findPath(new Set(['2,0']), { x: 0, y: 0 }, { x: 2, y: 0 }, 'enter');
    expect(path?.at(-1)).toEqual({ x: 2, y: 0 });
  });

  it('trả về null khi bị chặn kín', () => {
    expect(findPath(new Set(['1,0', '0,1']), { x: 0, y: 0 }, { x: 5, y: 5 }, 'enter')).toBeNull();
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

  it('không có đầu bếp thì không có món và không có khách', () => {
    const start = unwrap(fireStaff(createInitialState(T0), 's7'));
    const { state } = run(start, 60_000);
    expect(state.customers).toHaveLength(0);
    expect(state.servedTotal).toBe(0);
  });

  it('không có phục vụ thì khách chờ lâu sẽ bỏ về và trả lại món', () => {
    const start = unwrap(fireStaff(createInitialState(T0), 's8'));
    const stocked = { ...start, counter: { 'trung-chien': 1 } as GameState['counter'], stoveRecipes: {} };
    const { state, events } = run(stocked, PATIENCE_MS + 30_000);
    expect(events.some((e) => e.kind === 'angry')).toBe(true);
    expect(state.servedTotal).toBe(0);
    // Suất bị trả lại không mất: còn trên quầy hoặc đang được khách mới giữ.
    const reserved = state.customers.filter((c) => c.phase.kind === 'waiting').length;
    expect((state.counter['trung-chien'] ?? 0) + reserved).toBe(1);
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
    const empty = { ...createInitialState(T0), items: [], stoveRecipes: {} };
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
    while (state.staff.length < maxStaff(state)) state = unwrap(hireStaff(state, 'chef'));
    expect(hireStaff(state, 'chef').ok).toBe(false);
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

  it('không bán quầy cuối cùng, không bán bàn chưa dọn', () => {
    const start = { ...createInitialState(T0), bills: { i3: 5 } };
    expect(sellItem(start, 'i2').ok).toBe(false);
    expect(sellItem(start, 'i3').ok).toBe(false);
    expect(sellItem(start, 'i4').ok).toBe(true);
  });

  it('không chọn món chưa mở khóa cho bếp', () => {
    const start = createInitialState(T0);
    expect(setStoveRecipe(start, 'i1', 'lau-thai').ok).toBe(false);
    expect(unwrap(setStoveRecipe(start, 'i1', null)).stoveRecipes).toEqual({});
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

describe('lưu game', () => {
  it('lưu rồi đọc lại giữ nguyên dữ liệu đang chạy', () => {
    const { state } = run(createInitialState(T0), 45_000);
    expect(deserialize(JSON.stringify(state), T0 + 45_000)).toEqual(state);
  });

  it('xuất file rồi nhập lại được', () => {
    const { state } = run(createInitialState(T0), 20_000);
    expect(deserialize(exportSave(state), T0 + 20_000)).toEqual(state);
  });

  it('nâng cấp bản lưu v1, giữ xu, XP, đồ đạc và món đang nấu', () => {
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
    expect(state!.counter).toEqual({ 'trung-chien': 3, 'banh-mi': 6 });
    expect(state!.stoveRecipes).toEqual({ i1: 'trung-chien' });
    expect(state!.items.some((i) => i.defId === 'decor-aquarium')).toBe(true);
    // v1 không có quầy và nhân viên: được bổ sung.
    expect(state!.items.some((i) => i.defId === 'counter-wood')).toBe(true);
    expect(state!.staff.map((s) => s.role).sort()).toEqual(['chef', 'waiter']);
    // uid mới không trùng uid cũ.
    const ids = [...state!.items.map((i) => i.uid), ...state!.staff.map((s) => s.id)];
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('sửa phần lỗi thay vì bỏ cả bản lưu', () => {
    const state = createInitialState(T0);
    const broken = {
      ...state,
      bills: { i1: 5, i3: 9 },
      customers: [{ id: 'c99', tableUid: 'không-có', phase: { kind: 'arriving' }, pos: { x: 0, y: 0 }, path: [] }],
      staff: [{ ...state.staff[0], task: { kind: 'bay-lên-trời' } }, { ...state.staff[1], role: 'boss' }],
    };
    const repaired = deserialize(JSON.stringify(broken), T0);
    expect(repaired).not.toBeNull();
    expect(repaired!.coins).toBe(state.coins);
    expect(repaired!.bills).toEqual({ i3: 9 });
    expect(repaired!.customers).toEqual([]);
    expect(repaired!.staff).toHaveLength(1);
    expect(repaired!.staff[0]!.task).toBeNull();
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
