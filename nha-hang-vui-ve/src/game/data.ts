export type DishId =
  | 'trung-chien'
  | 'banh-mi'
  | 'com-tam'
  | 'pho-bo'
  | 'bun-cha'
  | 'banh-xeo'
  | 'lau-thai';

export interface Dish {
  readonly id: DishId;
  readonly name: string;
  readonly emoji: string;
  /** Thời gian nấu (giây) trên bếp có tốc độ 1. */
  readonly cookSeconds: number;
  readonly cost: number;
  readonly servings: number;
  readonly pricePerServing: number;
  readonly xp: number;
  readonly unlockLevel: number;
}

export const DISHES: readonly Dish[] = [
  { id: 'trung-chien', name: 'Trứng chiên', emoji: '🍳', cookSeconds: 15, cost: 5, servings: 4, pricePerServing: 4, xp: 2, unlockLevel: 1 },
  { id: 'banh-mi', name: 'Bánh mì', emoji: '🥖', cookSeconds: 45, cost: 15, servings: 6, pricePerServing: 5, xp: 4, unlockLevel: 1 },
  { id: 'com-tam', name: 'Cơm tấm', emoji: '🍚', cookSeconds: 120, cost: 40, servings: 8, pricePerServing: 9, xp: 8, unlockLevel: 2 },
  { id: 'pho-bo', name: 'Phở bò', emoji: '🍜', cookSeconds: 300, cost: 80, servings: 10, pricePerServing: 14, xp: 15, unlockLevel: 3 },
  { id: 'bun-cha', name: 'Bún chả', emoji: '🥢', cookSeconds: 600, cost: 150, servings: 12, pricePerServing: 20, xp: 25, unlockLevel: 4 },
  { id: 'banh-xeo', name: 'Bánh xèo', emoji: '🥞', cookSeconds: 1200, cost: 250, servings: 15, pricePerServing: 28, xp: 40, unlockLevel: 5 },
  { id: 'lau-thai', name: 'Lẩu Thái', emoji: '🍲', cookSeconds: 3600, cost: 600, servings: 20, pricePerServing: 55, xp: 90, unlockLevel: 6 },
];

export type ItemId =
  | 'table-wood'
  | 'table-marble'
  | 'stove-gas'
  | 'stove-pro'
  | 'counter-wood'
  | 'counter-glass'
  | 'decor-plant'
  | 'decor-painting'
  | 'decor-aquarium'
  | 'decor-piano'
  | 'decor-lucky-cat';

export type ItemKind = 'table' | 'stove' | 'counter' | 'decor';

interface ItemBase {
  readonly id: ItemId;
  readonly name: string;
  readonly emoji: string;
  readonly price: number;
  readonly unlockLevel: number;
  /** Độ đẹp: khách đến nhanh hơn và trả thêm tiền boa. */
  readonly beauty: number;
}

export type ItemDef =
  | (ItemBase & { readonly kind: 'table' })
  | (ItemBase & { readonly kind: 'stove'; readonly cookSpeed: number })
  | (ItemBase & { readonly kind: 'counter' })
  | (ItemBase & { readonly kind: 'decor' });

export const ITEMS: readonly ItemDef[] = [
  { id: 'table-wood', kind: 'table', name: 'Bàn gỗ', emoji: '🪑', price: 50, unlockLevel: 1, beauty: 0 },
  { id: 'table-marble', kind: 'table', name: 'Bàn đá cẩm thạch', emoji: '🛋️', price: 300, unlockLevel: 3, beauty: 3 },
  { id: 'stove-gas', kind: 'stove', name: 'Bếp ga', emoji: '🔥', price: 120, unlockLevel: 1, beauty: 0, cookSpeed: 1 },
  { id: 'stove-pro', kind: 'stove', name: 'Bếp công nghiệp', emoji: '♨️', price: 600, unlockLevel: 4, beauty: 0, cookSpeed: 1.5 },
  { id: 'counter-wood', kind: 'counter', name: 'Quầy gỗ', emoji: '🍱', price: 150, unlockLevel: 1, beauty: 0 },
  { id: 'counter-glass', kind: 'counter', name: 'Tủ kính', emoji: '🗄️', price: 500, unlockLevel: 4, beauty: 4 },
  { id: 'decor-plant', kind: 'decor', name: 'Chậu cây', emoji: '🪴', price: 30, unlockLevel: 1, beauty: 2 },
  { id: 'decor-painting', kind: 'decor', name: 'Bức tranh', emoji: '🖼️', price: 80, unlockLevel: 2, beauty: 5 },
  { id: 'decor-aquarium', kind: 'decor', name: 'Bể cá', emoji: '🐠', price: 200, unlockLevel: 3, beauty: 10 },
  { id: 'decor-piano', kind: 'decor', name: 'Đàn piano', emoji: '🎹', price: 800, unlockLevel: 5, beauty: 25 },
  { id: 'decor-lucky-cat', kind: 'decor', name: 'Mèo thần tài', emoji: '🐱', price: 1500, unlockLevel: 6, beauty: 40 },
];

export type StaffRole = 'chef' | 'waiter';

export interface StaffDef {
  readonly role: StaffRole;
  readonly title: string;
  readonly emoji: string;
  readonly basePrice: number;
  /** Tốc độ đi, đơn vị ô/giây. */
  readonly speed: number;
  readonly duty: string;
}

export const STAFF_DEFS: Readonly<Record<StaffRole, StaffDef>> = {
  chef: { role: 'chef', title: 'Đầu bếp', emoji: '🧑‍🍳', basePrice: 200, speed: 2.5, duty: 'Nấu món đã chọn ở bếp, bê lên quầy' },
  waiter: { role: 'waiter', title: 'Phục vụ', emoji: '🤵', basePrice: 150, speed: 3, duty: 'Bê món cho khách, dọn bàn, nhận tiền' },
};

export const STAFF_ROLES: readonly StaffRole[] = ['chef', 'waiter'];

export const STAFF_NAMES: readonly string[] = ['Lan', 'Minh', 'Hoa', 'Tuấn', 'Mai', 'Hùng', 'Thảo', 'Nam', 'Linh', 'Phúc', 'Vy', 'Khoa'];

export const CUSTOMER_AVATARS: readonly string[] = ['🧑', '👩', '👨', '👧', '👦', '👵', '👴', '🧕', '👱', '🧔'];

const DISH_BY_ID: ReadonlyMap<string, Dish> = new Map(DISHES.map((dish) => [dish.id, dish]));
const ITEM_BY_ID: ReadonlyMap<string, ItemDef> = new Map(ITEMS.map((item) => [item.id, item]));

export function isDishId(value: unknown): value is DishId {
  return typeof value === 'string' && DISH_BY_ID.has(value);
}

export function isStaffRole(value: unknown): value is StaffRole {
  return value === 'chef' || value === 'waiter';
}

export function isItemId(value: unknown): value is ItemId {
  return typeof value === 'string' && ITEM_BY_ID.has(value);
}

export function getDish(id: DishId): Dish {
  const dish = DISH_BY_ID.get(id);
  if (!dish) throw new Error(`Unknown dish: ${id}`);
  return dish;
}

export function getItemDef(id: ItemId): ItemDef {
  const item = ITEM_BY_ID.get(id);
  if (!item) throw new Error(`Unknown item: ${id}`);
  return item;
}
