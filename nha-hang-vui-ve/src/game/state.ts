import { BASE_SPAWN_MS, DOOR, START_COINS } from './config';
import type { DishId, ItemId } from './data';
import type { Point } from './grid';

export const SAVE_VERSION = 2;

export interface PlacedItem {
  readonly uid: string;
  readonly defId: ItemId;
  x: number;
  y: number;
}

/** Thứ di chuyển được trên sàn: vị trí theo đơn vị ô (có thể lẻ khi đang đi). */
export interface Agent {
  pos: Point;
  path: Point[];
}

export type ChefTask =
  | { kind: 'to-stove'; stoveUid: string }
  | { kind: 'cooking'; stoveUid: string; dishId: DishId; remainingMs: number; totalMs: number }
  | { kind: 'to-counter'; dishId: DishId; servings: number };

export type WaiterTask =
  | { kind: 'fetch'; customerId: string }
  | { kind: 'deliver'; customerId: string }
  | { kind: 'to-clean'; tableUid: string }
  | { kind: 'cleaning'; tableUid: string; remainingMs: number };

export interface Chef extends Agent {
  readonly id: string;
  readonly role: 'chef';
  readonly name: string;
  task: ChefTask | null;
}

export interface Waiter extends Agent {
  readonly id: string;
  readonly role: 'waiter';
  readonly name: string;
  task: WaiterTask | null;
}

export type Staff = Chef | Waiter;

export type CustomerPhase =
  | { kind: 'arriving' }
  | { kind: 'waiting'; dishId: DishId; patienceMs: number }
  | { kind: 'eating'; dishId: DishId; remainingMs: number }
  | { kind: 'leaving'; mood: 'happy' | 'angry' };

export interface Customer extends Agent {
  readonly id: string;
  readonly avatar: string;
  readonly tableUid: string;
  phase: CustomerPhase;
}

export interface GameState {
  version: typeof SAVE_VERSION;
  coins: number;
  xp: number;
  items: PlacedItem[];
  /** Món được chọn cho từng bếp (theo uid bếp). Bếp không có món thì đầu bếp bỏ qua. */
  stoveRecipes: Record<string, DishId>;
  /** Số suất đang có trên quầy (đã trừ phần khách gọi). */
  counter: Partial<Record<DishId, number>>;
  staff: Staff[];
  customers: Customer[];
  /** Bàn bẩn → tiền khách để lại, nhận khi dọn bàn. */
  bills: Record<string, number>;
  spawnCooldownMs: number;
  lastUpdatedAt: number;
  nextUid: number;
  servedTotal: number;
}

export function createInitialState(now: number): GameState {
  return {
    version: SAVE_VERSION,
    coins: START_COINS,
    xp: 0,
    items: [
      { uid: 'i1', defId: 'stove-gas', x: 0, y: 0 },
      { uid: 'i2', defId: 'counter-wood', x: 3, y: 0 },
      { uid: 'i3', defId: 'table-wood', x: 3, y: 3 },
      { uid: 'i4', defId: 'table-wood', x: 5, y: 3 },
      { uid: 'i5', defId: 'table-wood', x: 7, y: 3 },
      { uid: 'i6', defId: 'decor-plant', x: 9, y: 0 },
    ],
    stoveRecipes: { i1: 'trung-chien' },
    counter: {},
    staff: [
      { id: 's7', role: 'chef', name: 'Lan', pos: { x: 1, y: 1 }, path: [], task: null },
      { id: 's8', role: 'waiter', name: 'Minh', pos: { x: 4, y: 1 }, path: [], task: null },
    ],
    customers: [],
    bills: {},
    spawnCooldownMs: BASE_SPAWN_MS,
    lastUpdatedAt: now,
    nextUid: 9,
    servedTotal: 0,
  };
}

export const doorPoint = (): Point => ({ x: DOOR.x, y: DOOR.y });
