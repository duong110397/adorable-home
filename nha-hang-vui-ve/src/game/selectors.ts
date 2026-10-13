import { STAFF_PRICE_GROWTH } from './config';
import { getItemDef, STAFF_DEFS, type ItemDef, type ItemKind, type StaffRole } from './data';
import { findPath, tileKey, type PathGoal, type Point } from './grid';
import { levelFromXp } from './levels';
import type { Chef, Customer, GameState, PlacedItem, Waiter } from './state';

export function findItem(state: GameState, uid: string): PlacedItem | undefined {
  return state.items.find((item) => item.uid === uid);
}

export function itemAt(state: GameState, x: number, y: number): PlacedItem | undefined {
  return state.items.find((item) => item.x === x && item.y === y);
}

export function itemsOfKind(state: GameState, kind: ItemKind): PlacedItem[] {
  return state.items.filter((item) => getItemDef(item.defId).kind === kind);
}

export function itemDefOf(state: GameState, uid: string): ItemDef | undefined {
  const item = findItem(state, uid);
  return item && getItemDef(item.defId);
}

export function totalBeauty(state: GameState): number {
  return state.items.reduce((sum, item) => sum + getItemDef(item.defId).beauty, 0);
}

export function blockedTiles(state: GameState): Set<string> {
  return new Set(state.items.map(tileKey));
}

export interface Route {
  readonly target: PlacedItem;
  readonly path: Point[];
}

/** Đường ngắn nhất từ `from` tới một trong các đồ vật `targets`. */
export function nearestRoute(
  state: GameState,
  from: Point,
  targets: readonly PlacedItem[],
  goal: PathGoal = 'adjacent',
): Route | null {
  const blocked = blockedTiles(state);
  let best: Route | null = null;
  for (const target of targets) {
    const path = findPath(blocked, from, target, goal);
    if (path && (!best || path.length < best.path.length)) best = { target, path };
  }
  return best;
}

export const chefs = (state: GameState): Chef[] => state.staff.filter((s): s is Chef => s.role === 'chef');
export const waiters = (state: GameState): Waiter[] => state.staff.filter((s): s is Waiter => s.role === 'waiter');

/** Khách đang giữ bàn (chưa rời đi). */
export function seatedCustomer(state: GameState, tableUid: string): Customer | undefined {
  return state.customers.find((c) => c.tableUid === tableUid && c.phase.kind !== 'leaving');
}

export function isTableFree(state: GameState, tableUid: string): boolean {
  return !seatedCustomer(state, tableUid) && state.bills[tableUid] === undefined;
}

export function chefAtStove(state: GameState, stoveUid: string): Chef | undefined {
  return chefs(state).find(
    (chef) => (chef.task?.kind === 'to-stove' || chef.task?.kind === 'cooking') && chef.task.stoveUid === stoveUid,
  );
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

export function counterTotal(state: GameState): number {
  return Object.values(state.counter).reduce((sum, n) => sum + (n ?? 0), 0);
}

export function maxStaff(state: GameState): number {
  return 2 + levelFromXp(state.xp);
}

export function staffPrice(state: GameState, role: StaffRole): number {
  const count = state.staff.filter((s) => s.role === role).length;
  return Math.round(STAFF_DEFS[role].basePrice * (1 + STAFF_PRICE_GROWTH * Math.max(0, count - 1)));
}
