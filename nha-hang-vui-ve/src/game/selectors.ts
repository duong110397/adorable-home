import { MIN_EFFECTIVE_BEAUTY, STAFF_PRICE_GROWTH, TRASH_BEAUTY_PENALTY } from './config';
import { getExteriorDef, zoneOf, type ExteriorZone, type PlacedExterior } from './exterior';
import { getItemDef, STAFF_DEFS, type ItemDef, type ItemKind, type StaffRole } from './data';
import { coversTile, itemNeighbors, itemTiles, occupiedTiles } from './footprint';
import { findPath, reachableFrom, tileKey, type PathGoal, type Point, type WalkGrid } from './grid';
import { levelFromXp } from './levels';
import { pickupSpot } from './stations';
import { doorPoint, type Janitor, type Trash, type Chef, type Customer, type GameState, type PlacedItem, type Waiter } from './state';

export function findItem(state: GameState, uid: string): PlacedItem | undefined {
  return state.items.find((item) => item.uid === uid);
}

/** Đồ vật chiếm ô (x, y), kể cả ô thứ hai của đồ 2 ô. */
export function itemAt(state: GameState, x: number, y: number): PlacedItem | undefined {
  return state.items.find((item) => coversTile(item, x, y));
}

export function itemsOfKind(state: GameState, kind: ItemKind): PlacedItem[] {
  return state.items.filter((item) => getItemDef(item.defId).kind === kind);
}

function itemDefOf(state: GameState, uid: string): ItemDef | undefined {
  const item = findItem(state, uid);
  return item && getItemDef(item.defId);
}

/** Độ đẹp từ đồ trong nhà lẫn đồ trang trí ngoại thất. */
export function totalBeauty(state: GameState): number {
  const inside = state.items.reduce((sum, item) => sum + getItemDef(item.defId).beauty, 0);
  const outside = state.exterior.reduce((sum, item) => sum + getExteriorDef(item.defId).beauty, 0);
  return inside + outside;
}

/** Phần khách trả thêm khi ngồi bàn cao cấp (0 với bàn gỗ thường). */
export function tablePayBonus(state: GameState, tableUid: string): number {
  const def = itemDefOf(state, tableUid);
  return def?.kind === 'table' ? def.payBonus : 0;
}

export function exteriorAt(state: GameState, zone: ExteriorZone, slot: number): PlacedExterior | undefined {
  return state.exterior.find((item) => item.slot === slot && zoneOf(item) === zone);
}

/** Độ đẹp thực tế: đồ trang trí trừ đi phần bị rác làm xấu. Dùng cho tốc độ khách tới và tiền boa. */
export function effectiveBeauty(state: GameState): number {
  return Math.max(MIN_EFFECTIVE_BEAUTY, totalBeauty(state) - state.trash.length * TRASH_BEAUTY_PENALTY);
}

export function trashAt(state: GameState, x: number, y: number): Trash | undefined {
  return state.trash.find((t) => t.x === x && t.y === y);
}

const janitors = (state: GameState): Janitor[] => state.staff.filter((s): s is Janitor => s.role === 'janitor');

export function janitorFor(state: GameState, trashId: string): Janitor | undefined {
  return janitors(state).find((j) => j.task?.trashId === trashId);
}

/** Sàn để tìm đường: kích thước hiện tại + các ô bị đồ vật chắn. */
export function blockedTiles(state: GameState): WalkGrid {
  return { width: state.size.width, height: state.size.height, blocked: occupiedTiles(state.items) };
}

export interface Route {
  readonly target: PlacedItem;
  readonly path: Point[];
}

/**
 * Bàn, bếp mà nhân viên/khách không tới được từ cửa (bị đồ khác bao kín). Bếp cần tới được
 * ô lấy món phía trước (đầu bếp cũng đi qua ô này để vào bếp).
 * Đồ trang trí không cần lối đi nên không tính.
 */
export function unreachableItems(state: GameState): Set<string> {
  const reachable = reachableFrom(blockedTiles(state), doorPoint(state));
  const result = new Set<string>();
  for (const item of state.items) {
    const { kind } = getItemDef(item.defId);
    if (kind === 'decor') continue;
    const ok = kind === 'stove' ? reachable.has(tileKey(pickupSpot(item))) : itemNeighbors(item).some((p) => reachable.has(tileKey(p)));
    if (!ok) result.add(item.uid);
  }
  return result;
}

/**
 * Đường ngắn nhất từ `from` tới một trong các đồ vật `targets`. Kiểu "đứng cạnh" xét mọi ô
 * của đồ nhiều ô; kiểu "vào ô" đi vào ô gốc.
 */
export function nearestRoute(
  state: GameState,
  from: Point,
  targets: readonly PlacedItem[],
  goal: PathGoal = 'adjacent',
): Route | null {
  const blocked = blockedTiles(state);
  let best: Route | null = null;
  for (const target of targets) {
    const tiles = goal === 'adjacent' ? itemTiles(target) : [{ x: target.x, y: target.y }];
    for (const tile of tiles) {
      const path = findPath(blocked, from, tile, goal);
      if (path && (!best || path.length < best.path.length)) best = { target, path };
    }
  }
  return best;
}

export const chefs = (state: GameState): Chef[] => state.staff.filter((s): s is Chef => s.role === 'chef');
const waiters = (state: GameState): Waiter[] => state.staff.filter((s): s is Waiter => s.role === 'waiter');

/** Khách đang giữ bàn (chưa rời đi). Bàn đôi có thể có 2 khách. */
export function seatedCustomer(state: GameState, tableUid: string): Customer | undefined {
  return state.customers.find((c) => c.tableUid === tableUid && c.phase.kind !== 'leaving');
}

/** Ô khách ngồi: ô của bàn ứng với chỗ ngồi của khách (bàn đơn chỉ có ô gốc). */
export function seatTile(table: PlacedItem, seat: number | undefined): Point {
  const tiles = itemTiles(table);
  return tiles[seat ?? 0] ?? tiles[0]!;
}

/** Bàn bẩn dọn được khi không còn khách nào ngồi (bàn đôi: đợi cả hai ăn xong). */
export function canCollectTable(state: GameState, tableUid: string): boolean {
  return state.bills[tableUid] !== undefined && !seatedCustomer(state, tableUid);
}

export function isTableFree(state: GameState, tableUid: string): boolean {
  return !seatedCustomer(state, tableUid) && state.bills[tableUid] === undefined;
}

/** Đầu bếp được giao đứng bếp này. */
export function chefAtStove(state: GameState, stoveUid: string): Chef | undefined {
  return chefs(state).find((chef) => chef.stationUid === stoveUid);
}

/** Đầu bếp đang đứng trong ô bếp của mình (không phải đang đi tới). */
export function isChefAtStation(chef: Chef, stove: Point): boolean {
  return chef.path.length === 0 && chef.pos.x === stove.x && chef.pos.y === stove.y;
}

/** Đầu bếp đang có mặt ở bếp này: bếp nấu tốc độ thường, không có thì chậm gấp đôi. */
export function chefPresentAt(state: GameState, stove: PlacedItem): Chef | undefined {
  const chef = chefAtStove(state, stove.uid);
  return chef && isChefAtStation(chef, stove) ? chef : undefined;
}

/** Bếp đang nấu order của khách này. */
export function stoveForOrder(state: GameState, customerId: string): string | undefined {
  return Object.entries(state.stoveJobs).find(([, job]) => job.customerId === customerId)?.[0];
}

/** Bếp chưa có đầu bếp nào đứng. */
export function freeStoves(state: GameState): PlacedItem[] {
  return itemsOfKind(state, 'stove').filter((stove) => !chefAtStove(state, stove.uid));
}

export type OrderStatus = 'queued' | 'cooking' | 'ready';

export function orderStatus(state: GameState, customer: Customer): OrderStatus | null {
  if (customer.phase.kind !== 'waiting') return null;
  if (customer.phase.readyAt !== null) return 'ready';
  return stoveForOrder(state, customer.id) ? 'cooking' : 'queued';
}

export function waiterServing(state: GameState, customerId: string): Waiter | undefined {
  return waiters(state).find(
    (w) => (w.task?.kind === 'fetch' || w.task?.kind === 'deliver') && w.task.customerId === customerId,
  );
}

export function waiterCleaning(state: GameState, tableUid: string): Waiter | undefined {
  return waiters(state).find(
    (w) => (w.task?.kind === 'to-clean' || w.task?.kind === 'cleaning') && w.task.tableUid === tableUid,
  );
}

/** Món đã nấu xong đang để trên bếp này, chờ phục vụ ra lấy (chưa ai bưng đi). */
export function readyDishesAt(state: GameState, stoveUid: string): Customer[] {
  return state.customers.filter(
    (c) =>
      c.phase.kind === 'waiting' &&
      c.phase.readyAt === stoveUid &&
      waiterServing(state, c.id)?.task?.kind !== 'deliver',
  );
}

/** Tổng số nhân viên, gồm cả nhân viên khách sạn (chung giới hạn theo cấp). */
export function staffCount(state: GameState): number {
  return state.staff.length + (state.hotel?.staff.length ?? 0) + (state.spa?.staff.length ?? 0);
}

export function maxStaff(state: GameState): number {
  return 2 + levelFromXp(state.xp);
}

export function staffPrice(state: GameState, role: StaffRole): number {
  const count = state.staff.filter((s) => s.role === role).length;
  return Math.round(STAFF_DEFS[role].basePrice * (1 + STAFF_PRICE_GROWTH * Math.max(0, count - 1)));
}
