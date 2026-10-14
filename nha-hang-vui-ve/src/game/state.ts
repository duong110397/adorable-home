import { BASE_SPAWN_MS, START_COINS } from './config';
import type { DishId, ItemId } from './data';
import { BASE_GRID, doorOf, type GridSize, type Point } from './grid';
import type { PlacedExterior } from './exterior';
import { DEFAULT_SIGN, type Sign } from './sign';

export const SAVE_VERSION = 8;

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

/** Bếp đang nấu order của một khách. Có đầu bếp đứng thì nấu tốc độ thường, không có thì chậm gấp đôi. */
export interface StoveJob {
  customerId: string;
  dishId: DishId;
  /** Thời gian còn lại tính theo tốc độ có đầu bếp. */
  remainingMs: number;
  totalMs: number;
}

export type WaiterTask =
  | { kind: 'fetch'; customerId: string }
  | { kind: 'deliver'; customerId: string }
  | { kind: 'to-clean'; tableUid: string }
  | { kind: 'cleaning'; tableUid: string; remainingMs: number };

export interface Chef extends Agent {
  readonly id: string;
  readonly role: 'chef';
  readonly name: string;
  /** Bếp riêng của đầu bếp; đứng ngay trong ô bếp này. `null` khi chưa có bếp trống. */
  stationUid: string | null;
}

export interface Waiter extends Agent {
  readonly id: string;
  readonly role: 'waiter';
  readonly name: string;
  task: WaiterTask | null;
}

export type JanitorTask = { kind: 'to-trash'; trashId: string } | { kind: 'sweeping'; trashId: string; remainingMs: number };

export interface Janitor extends Agent {
  readonly id: string;
  readonly role: 'janitor';
  readonly name: string;
  task: JanitorTask | null;
}

export type Staff = Chef | Waiter | Janitor;

export type TrashKind = 'paper' | 'peel' | 'spill' | 'can';

/** Rác trên một ô sàn trống; không chắn đường đi nhưng làm giảm độ đẹp. */
export interface Trash {
  readonly id: string;
  readonly kind: TrashKind;
  x: number;
  y: number;
}

export type CustomerPhase =
  | { kind: 'arriving' }
  /** Đã gọi món; `readyAt` = uid bếp đang để món đã nấu xong, chờ phục vụ ra lấy. */
  | { kind: 'waiting'; dishId: DishId; patienceMs: number; readyAt: string | null }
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
  /** Kích thước sàn hiện tại (mở rộng được). */
  size: GridSize;
  items: PlacedItem[];
  /** Món đang nấu, theo uid bếp. */
  stoveJobs: Record<string, StoveJob>;
  staff: Staff[];
  customers: Customer[];
  /** Bàn bẩn → tiền khách để lại, nhận khi dọn bàn. */
  bills: Record<string, number>;
  trash: Trash[];
  spawnCooldownMs: number;
  lastUpdatedAt: number;
  nextUid: number;
  servedTotal: number;
  /** Biển hiệu ngoài mặt tiền. */
  sign: Sign;
  /** Đồ trang trí ngoại thất (mặt tiền, vỉa hè). */
  exterior: PlacedExterior[];
}

export function createInitialState(now: number): GameState {
  return {
    version: SAVE_VERSION,
    coins: START_COINS,
    xp: 0,
    size: { ...BASE_GRID },
    items: [
      // Đầu bếp đứng ngay trong ô bếp; phục vụ lấy món ở ô phía trước (1,1).
      { uid: 'i1', defId: 'stove-gas', x: 1, y: 0 },
      { uid: 'i3', defId: 'table-wood', x: 3, y: 3 },
      { uid: 'i4', defId: 'table-wood', x: 5, y: 3 },
      { uid: 'i5', defId: 'table-wood', x: 7, y: 3 },
      { uid: 'i6', defId: 'decor-plant', x: 9, y: 0 },
    ],
    stoveJobs: {},
    staff: [
      { id: 's7', role: 'chef', name: 'Lan', pos: { x: 1, y: 0 }, path: [], stationUid: 'i1' },
      { id: 's8', role: 'waiter', name: 'Minh', pos: { x: 4, y: 1 }, path: [], task: null },
    ],
    customers: [],
    bills: {},
    trash: [],
    spawnCooldownMs: BASE_SPAWN_MS,
    lastUpdatedAt: now,
    nextUid: 9,
    servedTotal: 0,
    sign: { ...DEFAULT_SIGN },
    exterior: [],
  };
}

export const doorPoint = (state: Pick<GameState, 'size'>): Point => doorOf(state.size);
