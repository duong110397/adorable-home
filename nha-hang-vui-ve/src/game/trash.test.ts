import { describe, expect, it } from 'vitest';
import { buyItem, hireStaff, pickUpTrash, type ActionResult } from './actions';
import { MAX_TRASH, MIN_EFFECTIVE_BEAUTY, TRASH_BEAUTY_PENALTY } from './config';
import { advance } from './engine';
import { deserialize } from './save';
import { effectiveBeauty, totalBeauty } from './selectors';
import { createInitialState, type GameState, type Trash } from './state';

const T0 = 1_000_000;
const always = () => 0; // rng = 0: lần nào khách cũng xả rác

function unwrap(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

const run = (state: GameState, ms: number, rng = always) => advance({ ...state, lastUpdatedAt: T0 }, T0 + ms, rng).state;

function withTrash(state: GameState, spots: Array<[number, number]>): GameState {
  const trash: Trash[] = spots.map(([x, y], i) => ({ id: `t${900 + i}`, kind: 'paper', x, y }));
  return { ...state, trash };
}

describe('rác', () => {
  it('khách ra về để lại rác ở ô trống cạnh bàn', () => {
    const state = run(createInitialState(T0), 90_000);
    expect(state.servedTotal).toBeGreaterThan(0);
    expect(state.trash.length).toBeGreaterThan(0);
    for (const trash of state.trash) {
      const nearTable = state.items.some(
        (i) => i.defId.startsWith('table') && Math.abs(i.x - trash.x) + Math.abs(i.y - trash.y) === 1,
      );
      expect(nearTable).toBe(true);
      expect(state.items.some((i) => i.x === trash.x && i.y === trash.y)).toBe(false);
    }
  });

  it('không bao giờ quá số rác tối đa', () => {
    const state = run(createInitialState(T0), 15 * 60_000);
    expect(state.trash.length).toBeLessThanOrEqual(MAX_TRASH);
  });

  it('rác làm giảm độ đẹp, có mức sàn', () => {
    const clean = createInitialState(T0);
    const dirty = withTrash(clean, [[2, 4], [4, 4], [6, 4]]);
    expect(effectiveBeauty(dirty)).toBe(totalBeauty(clean) - 3 * TRASH_BEAUTY_PENALTY);
    const filthy = withTrash(clean, Array.from({ length: 15 }, (_, i) => [i % 10, 4 + Math.floor(i / 10)] as [number, number]));
    expect(effectiveBeauty(filthy)).toBe(MIN_EFFECTIVE_BEAUTY);
  });

  it('người chơi bấm nhặt rác', () => {
    const dirty = withTrash(createInitialState(T0), [[2, 4]]);
    const cleaned = unwrap(pickUpTrash(dirty, 't900'));
    expect(cleaned.trash).toEqual([]);
    expect(cleaned.xp).toBe(dirty.xp + 1);
    expect(pickUpTrash(cleaned, 't900').ok).toBe(false);
  });

  it('đặt đồ lên ô có rác thì rác được dọn luôn', () => {
    const dirty = { ...withTrash(createInitialState(T0), [[2, 4]]), coins: 1000 };
    expect(unwrap(buyItem(dirty, 'decor-plant', 2, 4)).trash).toEqual([]);
  });
});

describe('nhân viên vệ sinh', () => {
  it('phải thuê, có giá, tính vào số nhân viên tối đa', () => {
    const start = createInitialState(T0);
    const hired = unwrap(hireStaff(start, 'janitor'));
    expect(hired.coins).toBe(start.coins - 120);
    expect(hired.staff.filter((s) => s.role === 'janitor')).toHaveLength(1);
    expect(hireStaff({ ...start, coins: 50 }, 'janitor').ok).toBe(false);
  });

  it('tự đi quét hết rác trên sàn', () => {
    const start = unwrap(hireStaff(withTrash(createInitialState(T0), [[2, 4], [8, 5], [6, 1]]), 'janitor'));
    // Không cho khách vào để chỉ đo việc quét rác.
    const quiet = { ...start, spawnCooldownMs: 1e9 };
    const after = run(quiet, 25_000);
    expect(after.trash).toEqual([]);
    expect(after.xp).toBe(quiet.xp + 3);
  });

  it('không có nhân viên vệ sinh thì rác nằm nguyên', () => {
    const quiet = { ...withTrash(createInitialState(T0), [[2, 4]]), spawnCooldownMs: 1e9 };
    expect(run(quiet, 25_000).trash).toHaveLength(1);
  });
});

describe('lưu rác', () => {
  it('lưu rồi đọc lại giữ nguyên rác và nhân viên vệ sinh', () => {
    const state = unwrap(hireStaff(withTrash(createInitialState(T0), [[2, 4]]), 'janitor'));
    expect(deserialize(JSON.stringify(state), T0)).toEqual(state);
  });

  it('bỏ rác không hợp lệ: trên đồ vật, ở cửa, ngoài sàn, trùng ô', () => {
    const base = createInitialState(T0);
    const bad = {
      ...base,
      trash: [
        { id: 'a', kind: 'paper', x: 3, y: 3 }, // trên bàn
        { id: 'b', kind: 'paper', x: 0, y: 6 }, // cửa
        { id: 'c', kind: 'paper', x: 99, y: 0 },
        { id: 'd', kind: 'bom', x: 2, y: 4 },
        { id: 'e', kind: 'peel', x: 2, y: 5 },
        { id: 'f', kind: 'can', x: 2, y: 5 }, // trùng ô
      ],
    };
    expect(deserialize(JSON.stringify(bad), T0)!.trash).toEqual([{ id: 'e', kind: 'peel', x: 2, y: 5 }]);
  });

  it('bản lưu v6 (chưa có rác) được nâng cấp', () => {
    const { trash: _trash, ...rest } = createInitialState(T0);
    const state = deserialize(JSON.stringify({ ...rest, version: 6 }), T0)!;
    expect(state.trash).toEqual([]);
  });
});
