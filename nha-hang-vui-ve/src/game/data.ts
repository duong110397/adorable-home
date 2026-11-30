export type DishId =
  | 'trung-chien'
  | 'banh-mi'
  | 'che-ba-mau'
  | 'goi-cuon'
  | 'com-tam'
  | 'banh-cuon'
  | 'pho-bo'
  | 'bun-bo-hue'
  | 'bun-cha'
  | 'com-ga'
  | 'banh-xeo'
  | 'ca-kho-to'
  | 'lau-thai'
  | 'bo-luc-lac'
  | 'tom-hum';

/** Món rẻ nhất nấu 5 giây, mỗi hạng cao hơn thêm 2 giây (trên bếp tốc độ 1). */
const BASE_COOK_SECONDS = 5;
const COOK_SECONDS_STEP = 2;

export interface Dish {
  readonly id: DishId;
  readonly name: string;
  readonly emoji: string;
  /** Hạng món: 0 là món bình dân nhất. Hạng càng cao càng đắt, nấu càng lâu, càng ít được gọi. */
  readonly tier: number;
  /** Thời gian nấu một suất (giây) trên bếp có tốc độ 1. */
  readonly cookSeconds: number;
  /** Giá một suất khách trả (chưa tính tiền boa từ độ đẹp). */
  readonly price: number;
  /** XP nhận được khi nấu xong một suất. */
  readonly xp: number;
  readonly unlockLevel: number;
}

/** Thực đơn theo thứ tự từ bình dân tới cao cấp. */
const MENU = [
  { id: 'trung-chien', name: 'Trứng chiên', emoji: '🍳', price: 3, xp: 1, unlockLevel: 1 },
  { id: 'banh-mi', name: 'Bánh mì', emoji: '🥖', price: 5, xp: 1, unlockLevel: 1 },
  { id: 'che-ba-mau', name: 'Chè ba màu', emoji: '🍧', price: 6, xp: 1, unlockLevel: 2 },
  { id: 'goi-cuon', name: 'Gỏi cuốn', emoji: '🌯', price: 7, xp: 2, unlockLevel: 2 },
  { id: 'com-tam', name: 'Cơm tấm', emoji: '🍚', price: 8, xp: 2, unlockLevel: 2 },
  { id: 'banh-cuon', name: 'Bánh cuốn', emoji: '🥟', price: 10, xp: 2, unlockLevel: 3 },
  { id: 'pho-bo', name: 'Phở bò', emoji: '🍜', price: 12, xp: 2, unlockLevel: 3 },
  { id: 'bun-bo-hue', name: 'Bún bò Huế', emoji: '🌶️', price: 14, xp: 3, unlockLevel: 4 },
  { id: 'bun-cha', name: 'Bún chả', emoji: '🥢', price: 16, xp: 3, unlockLevel: 4 },
  { id: 'com-ga', name: 'Cơm gà Hội An', emoji: '🍗', price: 19, xp: 3, unlockLevel: 5 },
  { id: 'banh-xeo', name: 'Bánh xèo', emoji: '🥞', price: 22, xp: 3, unlockLevel: 5 },
  { id: 'ca-kho-to', name: 'Cá kho tộ', emoji: '🐟', price: 26, xp: 4, unlockLevel: 6 },
  { id: 'lau-thai', name: 'Lẩu Thái', emoji: '🍲', price: 30, xp: 4, unlockLevel: 6 },
  { id: 'bo-luc-lac', name: 'Bò lúc lắc', emoji: '🥩', price: 36, xp: 5, unlockLevel: 7 },
  { id: 'tom-hum', name: 'Tôm hùm nướng', emoji: '🦞', price: 45, xp: 6, unlockLevel: 8 },
] as const satisfies readonly Omit<Dish, 'tier' | 'cookSeconds'>[];

export const DISHES: readonly Dish[] = MENU.map((dish, tier) => ({
  ...dish,
  tier,
  cookSeconds: BASE_COOK_SECONDS + COOK_SECONDS_STEP * tier,
}));

export type ItemId =
  | 'table-wood'
  | 'table-bamboo'
  | 'table-marble'
  | 'table-royal'
  | 'table-gold'
  | 'table-couple'
  | 'stove-gas'
  | 'stove-pro'
  | 'stove-induction'
  | 'decor-plant'
  | 'decor-painting'
  | 'decor-aquarium'
  | 'decor-piano'
  | 'decor-lucky-cat';

export type ItemKind = 'table' | 'stove' | 'decor';

interface ItemBase {
  readonly id: ItemId;
  readonly name: string;
  readonly emoji: string;
  readonly price: number;
  readonly unlockLevel: number;
  /** Độ đẹp: khách đến nhanh hơn và trả thêm tiền boa. */
  readonly beauty: number;
  /**
   * Hạng trong cùng loại (bàn/bếp): chỉ đồ hạng cao hơn mới được thay thế đồ đang đặt.
   * Đồ trang trí không nâng cấp nên luôn là 0.
   */
  readonly tier: number;
  /**
   * Số ô chiếm theo hàng ngang khi chưa xoay (mặc định 1). Ô thứ hai nằm bên phải ô gốc,
   * xoay 90° thì quay theo (xem `itemTiles`). Bàn nhiều ô có mỗi ô một chỗ ngồi.
   */
  readonly cells?: 1 | 2;
}

export type ItemDef =
  /** `payBonus`: khách ngồi bàn này trả thêm (0.2 = +20%). */
  | (ItemBase & { readonly kind: 'table'; readonly payBonus: number })
  | (ItemBase & { readonly kind: 'stove'; readonly cookSpeed: number })
  | (ItemBase & { readonly kind: 'decor' });

export const ITEMS: readonly ItemDef[] = [
  { id: 'table-wood', kind: 'table', name: 'Bàn gỗ', emoji: '🪑', price: 50, unlockLevel: 1, beauty: 0, tier: 1, payBonus: 0 },
  { id: 'table-bamboo', kind: 'table', name: 'Bàn tre', emoji: '🎋', price: 120, unlockLevel: 2, beauty: 1, tier: 2, payBonus: 0.05 },
  { id: 'table-marble', kind: 'table', name: 'Bàn đá cẩm thạch', emoji: '🛋️', price: 300, unlockLevel: 3, beauty: 3, tier: 3, payBonus: 0.1 },
  { id: 'table-royal', kind: 'table', name: 'Bàn gỗ lim chạm khắc', emoji: '🏮', price: 800, unlockLevel: 5, beauty: 6, tier: 4, payBonus: 0.2 },
  { id: 'table-gold', kind: 'table', name: 'Bàn dát vàng hoàng gia', emoji: '👑', price: 2000, unlockLevel: 7, beauty: 12, tier: 5, payBonus: 0.35 },
  // Bàn đôi: 2 ô, sofa đôi liền khối cùng một phía, chỉ đón cặp đôi (2 khách vào cùng lúc).
  { id: 'table-couple', kind: 'table', name: 'Bàn đôi tình nhân', emoji: '💑', price: 260, unlockLevel: 2, beauty: 4, tier: 1, payBonus: 0.1, cells: 2 },
  { id: 'stove-gas', kind: 'stove', name: 'Bếp ga', emoji: '🔥', price: 120, unlockLevel: 1, beauty: 0, tier: 1, cookSpeed: 1 },
  { id: 'stove-pro', kind: 'stove', name: 'Bếp công nghiệp', emoji: '♨️', price: 600, unlockLevel: 4, beauty: 0, tier: 2, cookSpeed: 1.5 },
  { id: 'stove-induction', kind: 'stove', name: 'Bếp từ cao cấp', emoji: '⚡', price: 1500, unlockLevel: 6, beauty: 2, tier: 3, cookSpeed: 2 },
  { id: 'decor-plant', kind: 'decor', name: 'Chậu cây', emoji: '🪴', price: 30, unlockLevel: 1, beauty: 2, tier: 0 },
  { id: 'decor-painting', kind: 'decor', name: 'Bức tranh', emoji: '🖼️', price: 80, unlockLevel: 2, beauty: 5, tier: 0 },
  { id: 'decor-aquarium', kind: 'decor', name: 'Bể cá', emoji: '🐠', price: 200, unlockLevel: 3, beauty: 10, tier: 0 },
  { id: 'decor-piano', kind: 'decor', name: 'Đàn piano', emoji: '🎹', price: 800, unlockLevel: 5, beauty: 25, tier: 0 },
  { id: 'decor-lucky-cat', kind: 'decor', name: 'Mèo thần tài', emoji: '🐱', price: 1500, unlockLevel: 6, beauty: 40, tier: 0 },
];

export type StaffRole = 'chef' | 'waiter' | 'janitor';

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
  chef: { role: 'chef', title: 'Đầu bếp', emoji: '🧑‍🍳', basePrice: 200, speed: 2.5, duty: 'Đứng một bếp riêng, giúp bếp nấu nhanh gấp đôi' },
  waiter: { role: 'waiter', title: 'Phục vụ', emoji: '🤵', basePrice: 150, speed: 3, duty: 'Ra bếp lấy món bưng cho khách, dọn bàn, nhận tiền' },
  janitor: { role: 'janitor', title: 'Vệ sinh', emoji: '🧹', basePrice: 120, speed: 2.8, duty: 'Quét rác trên sàn, giữ nhà hàng sạch đẹp' },
};

export const STAFF_ROLES: readonly StaffRole[] = ['chef', 'waiter', 'janitor'];

export const STAFF_NAMES: readonly string[] = ['Lan', 'Minh', 'Hoa', 'Tuấn', 'Mai', 'Hùng', 'Thảo', 'Nam', 'Linh', 'Phúc', 'Vy', 'Khoa'];
/** Tên cho vị trí chỉ tuyển nữ (lễ tân khách sạn). */
export const FEMALE_STAFF_NAMES: readonly string[] = ['Lan', 'Hoa', 'Mai', 'Thảo', 'Linh', 'Vy', 'Ngọc', 'Trang', 'Quỳnh', 'Hương'];
/** Tên cho vị trí chỉ tuyển nam (kỹ thuật viên spa nam). */
export const MALE_STAFF_NAMES: readonly string[] = ['Minh', 'Tuấn', 'Hùng', 'Nam', 'Phúc', 'Khoa', 'Dũng', 'Long', 'Bảo', 'Huy'];

export const CUSTOMER_AVATARS: readonly string[] = ['🧑', '👩', '👨', '👧', '👦', '👵', '👴', '🧕', '👱', '🧔'];

const DISH_BY_ID: ReadonlyMap<string, Dish> = new Map(DISHES.map((dish) => [dish.id, dish]));
const ITEM_BY_ID: ReadonlyMap<string, ItemDef> = new Map(ITEMS.map((item) => [item.id, item]));

export function isDishId(value: unknown): value is DishId {
  return typeof value === 'string' && DISH_BY_ID.has(value);
}

export function isStaffRole(value: unknown): value is StaffRole {
  return value === 'chef' || value === 'waiter' || value === 'janitor';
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

/** Các món cao cấp hơn có thể thay thế đồ vật này (cùng loại, hạng cao hơn). */
export function upgradesFor(defId: ItemId): ItemDef[] {
  const current = getItemDef(defId);
  if (current.kind === 'decor') return [];
  // Chỉ thay bằng đồ cùng kích thước (bàn đơn không biến thành bàn đôi và ngược lại).
  return ITEMS.filter((item) => item.kind === current.kind && item.tier > current.tier && cellsOf(item) === cellsOf(current));
}

/** Số ô đồ vật chiếm (cũng là số chỗ ngồi của bàn). */
export const cellsOf = (def: ItemDef): 1 | 2 => def.cells ?? 1;
