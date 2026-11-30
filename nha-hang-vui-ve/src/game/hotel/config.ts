import type { HotelStaffRole, RoomTier } from '../state';

/** Xây tầng 2: cần cấp và xu. */
export const HOTEL_UNLOCK_LEVEL = 8;
export const HOTEL_BUILD_COST = 3_000;

export const GUEST_SPEED = 1.8;
/** Thời gian làm thủ tục ở quầy khi có lễ tân. */
export const CHECKIN_MS = 2_500;
/** Chờ ở quầy quá lâu (không có lễ tân) thì bỏ về. */
export const CHECKIN_PATIENCE_MS = 40_000;
export const ROOM_CLEAN_MS = 4_000;

export interface RoomTierDef {
  readonly tier: RoomTier;
  readonly name: string;
  readonly emoji: string;
  /** Giá mở phòng (hạng thường) hoặc nâng lên hạng này. */
  readonly cost: number;
  /** Tiền một lượt thuê (chưa tính tiền boa từ độ đẹp). */
  readonly rate: number;
  readonly stayMs: number;
  readonly xp: number;
}

export const ROOM_TIERS: Readonly<Record<RoomTier, RoomTierDef>> = {
  standard: { tier: 'standard', name: 'Phòng thường', emoji: '🛏️', cost: 300, rate: 30, stayMs: 60_000, xp: 3 },
  double: { tier: 'double', name: 'Phòng đôi', emoji: '🛌', cost: 900, rate: 70, stayMs: 75_000, xp: 5 },
  vip: { tier: 'vip', name: 'Phòng VIP', emoji: '👑', cost: 2_500, rate: 160, stayMs: 90_000, xp: 8 },
};

export const TIER_ORDER: readonly RoomTier[] = ['standard', 'double', 'vip'];

export function nextTier(tier: RoomTier): RoomTier | null {
  return TIER_ORDER[TIER_ORDER.indexOf(tier) + 1] ?? null;
}

export const isRoomTier = (v: unknown): v is RoomTier => v === 'standard' || v === 'double' || v === 'vip';

export interface HotelStaffDef {
  readonly role: HotelStaffRole;
  readonly title: string;
  readonly emoji: string;
  readonly basePrice: number;
  /** Ô/giây. */
  readonly speed: number;
  readonly duty: string;
  /** Số người tối đa cho nghề này (`null` = không giới hạn riêng). */
  readonly max: number | null;
}

export const HOTEL_STAFF_DEFS: Readonly<Record<HotelStaffRole, HotelStaffDef>> = {
  receptionist: {
    role: 'receptionist',
    title: 'Lễ tân',
    emoji: '💁',
    basePrice: 250,
    speed: 2.5,
    duty: 'Đứng quầy làm thủ tục nhận phòng; không có lễ tân thì không có khách thuê phòng',
    max: 1,
  },
  housekeeper: {
    role: 'housekeeper',
    title: 'Buồng phòng',
    emoji: '🧺',
    basePrice: 180,
    speed: 2.8,
    duty: 'Dọn phòng sau khi khách trả phòng để cho thuê tiếp',
    max: null,
  },
};

export const HOTEL_STAFF_ROLES: readonly HotelStaffRole[] = ['receptionist', 'housekeeper'];

export const isHotelStaffRole = (v: unknown): v is HotelStaffRole => v === 'receptionist' || v === 'housekeeper';
