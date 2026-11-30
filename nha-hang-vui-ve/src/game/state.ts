import { BASE_SPAWN_MS, START_COINS } from './config';
import type { DishId, ItemId } from './data';
import { BASE_GRID, doorOf, type GridSize, type Point } from './grid';
import type { PlacedExterior } from './exterior';
import { DEFAULT_SIGN, type Sign } from './sign';

export const SAVE_VERSION = 9;

/** Số lần xoay 90° theo chiều kim đồng hồ (nhìn từ trên xuống). 0 = mặc định: ghế phía sau, khách quay mặt ra trước. */
export type Rotation = 0 | 1 | 2 | 3;

export const isRotation = (v: unknown): v is Rotation => v === 0 || v === 1 || v === 2 || v === 3;

export interface PlacedItem {
  readonly uid: string;
  readonly defId: ItemId;
  x: number;
  y: number;
  /** Hướng xoay (chỉ để hiển thị: ghế và khách ngồi phía nào của bàn). Bỏ trống = 0. */
  rotation?: Rotation;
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
  /** Chỗ ngồi ở bàn nhiều ô (0 = ô gốc, 1 = ô thứ hai). Bỏ trống = 0. */
  seat?: 0 | 1;
  /** Ăn xong thì rủ nhau lên tầng 2 thuê phòng (chỉ để hiển thị lúc ra về). */
  upstairs?: boolean;
}

// ------------------------------------------------------------------ Khách sạn (tầng 2)

export type RoomTier = 'standard' | 'double' | 'vip';

/** Phòng đã mở (phòng chưa mở không có trong `Hotel.rooms`). */
export interface HotelRoom {
  tier: RoomTier;
  /** Khách vừa trả phòng, cần dọn trước khi cho thuê tiếp. */
  dirty: boolean;
  /** Khách đang giữ phòng (từ lúc đến cho tới lúc trả phòng / bỏ về). */
  guestId: string | null;
}

export type HotelGuestPhase =
  | { kind: 'arriving' }
  /** Đứng ở quầy: có lễ tân thì làm thủ tục (`progressMs` tăng), không thì mất kiên nhẫn. */
  | { kind: 'checkin'; patienceMs: number; progressMs: number }
  | { kind: 'to-room' }
  | { kind: 'staying'; remainingMs: number }
  /** `spa`: trả phòng xong rủ nhau lên tầng 3 spa (đã giữ chỗ ở đó). */
  | { kind: 'leaving'; mood: 'happy' | 'angry'; spa?: boolean };

/** Khách thuê phòng: toạ độ theo lưới tầng 2. */
export interface HotelGuest extends Agent {
  readonly id: string;
  readonly roomId: string;
  phase: HotelGuestPhase;
}

export type HousekeeperTask = { kind: 'to-room'; roomId: string } | { kind: 'cleaning'; roomId: string; remainingMs: number };

export interface Receptionist extends Agent {
  readonly id: string;
  readonly role: 'receptionist';
  readonly name: string;
}

export interface Housekeeper extends Agent {
  readonly id: string;
  readonly role: 'housekeeper';
  readonly name: string;
  task: HousekeeperTask | null;
}

export type HotelStaff = Receptionist | Housekeeper;
export type HotelStaffRole = HotelStaff['role'];

export interface Hotel {
  /** Theo mã ô phòng trong bố cục (xem hotel/layout.ts). */
  rooms: Record<string, HotelRoom>;
  guests: HotelGuest[];
  staff: HotelStaff[];
  checkoutsTotal: number;
}

// ------------------------------------------------------------------ Spa (tầng 3)

export type SpaTier = 'massage' | 'stone' | 'jacuzzi';

/** Phòng trị liệu đã mở (phòng chưa mở không có trong `Spa.cabins`). */
export interface SpaCabin {
  tier: SpaTier;
  /** Khách vừa về, cần thay khăn trước khi đón cặp tiếp theo. */
  dirty: boolean;
  /** Cặp đôi đang giữ phòng (từ lúc lên lầu tới lúc về). */
  guestId: string | null;
}

export type SpaGuestPhase =
  /** Đang leo cầu thang từ tầng 2 lên (chưa hiện trên tầng 3). */
  | { kind: 'climbing'; remainingMs: number }
  | { kind: 'to-cabin' }
  /** Nằm chờ kỹ thuật viên; hết kiên nhẫn thì bỏ về. */
  | { kind: 'waiting'; patienceMs: number }
  /** Bước 1: massage tinh dầu (KTV nữ làm cho nam, KTV nam làm cho nữ). */
  | { kind: 'massage'; remainingMs: number }
  | { kind: 'to-tub' }
  /** Bước 2: hai người tắm bồn sục riêng, không cần kỹ thuật viên. */
  | { kind: 'bathing'; remainingMs: number }
  | { kind: 'leaving'; mood: 'happy' | 'angry' };

/** Cặp đôi đi spa (luôn một nam một nữ): toạ độ theo lưới tầng 3 (cùng bố cục phòng với tầng 2). */
export interface SpaGuest extends Agent {
  readonly id: string;
  readonly cabinId: string;
  phase: SpaGuestPhase;
  /** Đồng ý dùng thêm dịch vụ đặc biệt với kỹ thuật viên (massage lâu hơn, trả thêm tiền). */
  special?: boolean;
}

export type TherapistTask =
  | { kind: 'to-massage'; cabinId: string }
  | { kind: 'massaging'; cabinId: string }
  | { kind: 'to-towels'; cabinId: string }
  | { kind: 'towels'; cabinId: string; remainingMs: number };

/** Kỹ thuật viên nữ massage cho khách nam, kỹ thuật viên nam massage cho khách nữ. */
export type TherapistGender = 'female' | 'male';

export interface Therapist extends Agent {
  readonly id: string;
  readonly role: 'therapist';
  readonly gender: TherapistGender;
  readonly name: string;
  task: TherapistTask | null;
}

export interface Spa {
  /** Theo mã suite (xem spa/layout.ts). */
  cabins: Record<string, SpaCabin>;
  guests: SpaGuest[];
  staff: Therapist[];
  visitsTotal: number;
  /** Người chơi cho phép kỹ thuật viên làm "dịch vụ đặc biệt" với khách (mặc định tắt). */
  specialService: boolean;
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
  /** Tầng 2 khách sạn; `null` khi chưa xây. */
  hotel: Hotel | null;
  /** Tầng 3 spa; `null` khi chưa xây (cần có tầng 2 trước). */
  spa: Spa | null;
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
    hotel: null,
    spa: null,
  };
}

export const doorPoint = (state: Pick<GameState, 'size'>): Point => doorOf(state.size);
