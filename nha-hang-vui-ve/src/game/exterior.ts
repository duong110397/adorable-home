/**
 * Đồ trang trí ngoại thất: đặt vào các ô dọc mặt tiền, mỗi cột sàn ứng với một ô.
 * - `wall`: treo trên tường mặt tiền (mọi cột).
 * - `ground`: đặt trên vỉa hè trước nhà hàng (trừ cột cửa ra vào để khách đi vào).
 */

export type ExteriorZone = 'wall' | 'ground';

export type ExteriorId =
  | 'ext-lantern'
  | 'ext-flower-box'
  | 'ext-string-lights'
  | 'ext-clock'
  | 'ext-neon-cat'
  | 'ext-potted-tree'
  | 'ext-menu-board'
  | 'ext-umbrella-table'
  | 'ext-bicycle'
  | 'ext-fountain'
  | 'ext-golden-cat';

export interface ExteriorDef {
  readonly id: ExteriorId;
  readonly name: string;
  readonly emoji: string;
  readonly zone: ExteriorZone;
  readonly price: number;
  readonly unlockLevel: number;
  readonly beauty: number;
}

export const EXTERIOR_ITEMS: readonly ExteriorDef[] = [
  { id: 'ext-lantern', name: 'Đèn lồng đỏ', emoji: '🏮', zone: 'wall', price: 60, unlockLevel: 1, beauty: 2 },
  { id: 'ext-flower-box', name: 'Bồn hoa cửa sổ', emoji: '🌺', zone: 'wall', price: 90, unlockLevel: 1, beauty: 3 },
  { id: 'ext-string-lights', name: 'Dây đèn nháy', emoji: '✨', zone: 'wall', price: 150, unlockLevel: 2, beauty: 4 },
  { id: 'ext-clock', name: 'Đồng hồ treo', emoji: '🕰️', zone: 'wall', price: 200, unlockLevel: 3, beauty: 5 },
  { id: 'ext-neon-cat', name: 'Đèn neon mèo', emoji: '🐈', zone: 'wall', price: 400, unlockLevel: 5, beauty: 10 },
  { id: 'ext-potted-tree', name: 'Cây cảnh chậu', emoji: '🌳', zone: 'ground', price: 80, unlockLevel: 1, beauty: 2 },
  { id: 'ext-menu-board', name: 'Bảng menu', emoji: '🪧', zone: 'ground', price: 70, unlockLevel: 1, beauty: 2 },
  { id: 'ext-umbrella-table', name: 'Bàn dù ngoài trời', emoji: '⛱️', zone: 'ground', price: 250, unlockLevel: 2, beauty: 6 },
  { id: 'ext-bicycle', name: 'Xe đạp hoa', emoji: '🚲', zone: 'ground', price: 180, unlockLevel: 3, beauty: 5 },
  { id: 'ext-fountain', name: 'Đài phun nước', emoji: '⛲', zone: 'ground', price: 600, unlockLevel: 4, beauty: 14 },
  { id: 'ext-golden-cat', name: 'Tượng mèo vàng', emoji: '🐱', zone: 'ground', price: 1200, unlockLevel: 6, beauty: 25 },
];

export const EXTERIOR_ZONES: readonly ExteriorZone[] = ['wall', 'ground'];
export const ZONE_LABELS: Readonly<Record<ExteriorZone, string>> = { wall: 'Treo tường mặt tiền', ground: 'Đặt trên vỉa hè' };

const BY_ID: ReadonlyMap<string, ExteriorDef> = new Map(EXTERIOR_ITEMS.map((d) => [d.id, d]));

export const isExteriorId = (value: unknown): value is ExteriorId => typeof value === 'string' && BY_ID.has(value);

export function getExteriorDef(id: ExteriorId): ExteriorDef {
  const def = BY_ID.get(id);
  if (!def) throw new Error(`Unknown exterior item: ${id}`);
  return def;
}

/** Đồ ngoại thất đã đặt: `slot` là số cột tính từ trái của mặt tiền. */
export interface PlacedExterior {
  readonly uid: string;
  readonly defId: ExteriorId;
  slot: number;
}

/** Ô hợp lệ cho từng khu, theo chiều rộng nhà hàng. Cột 0 trên vỉa hè là lối vào cửa. */
export function isValidSlot(zone: ExteriorZone, slot: number, width: number): boolean {
  if (!Number.isInteger(slot) || slot < 0 || slot >= width) return false;
  return zone === 'wall' || slot !== 0;
}

export const zoneOf = (item: PlacedExterior): ExteriorZone => getExteriorDef(item.defId).zone;
