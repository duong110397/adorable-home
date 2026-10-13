import { SELL_REFUND_RATIO } from './config';
import { getDish, getItemDef, STAFF_DEFS, STAFF_NAMES, type DishId, type ItemDef, type ItemId, type StaffRole } from './data';
import { isDoor, isInBounds } from './grid';
import { levelFromXp } from './levels';
import {
  chefAtStove,
  findItem,
  itemAt,
  itemsOfKind,
  maxStaff,
  seatedCustomer,
  staffPrice,
} from './selectors';
import { collectBill } from './sim/common';
import { doorPoint, type GameState } from './state';

export type ActionResult = { readonly ok: true; readonly state: GameState } | { readonly ok: false; readonly error: string };

const fail = (error: string): ActionResult => ({ ok: false, error });
const succeed = (state: GameState): ActionResult => ({ ok: true, state });

export function sellPrice(def: ItemDef): number {
  return Math.floor(def.price * SELL_REFUND_RATIO);
}

function checkPlacement(state: GameState, x: number, y: number, ignoreUid?: string): string | null {
  if (!isInBounds(x, y)) return 'Vị trí không hợp lệ.';
  if (isDoor(x, y)) return 'Không đặt đồ chắn cửa ra vào.';
  const occupant = itemAt(state, x, y);
  if (occupant && occupant.uid !== ignoreUid) return 'Ô này đã có đồ.';
  return null;
}

export function setStoveRecipe(prev: GameState, stoveUid: string, dishId: DishId | null): ActionResult {
  const stove = findItem(prev, stoveUid);
  if (!stove || getItemDef(stove.defId).kind !== 'stove') return fail('Không tìm thấy bếp.');
  if (dishId) {
    const dish = getDish(dishId);
    if (levelFromXp(prev.xp) < dish.unlockLevel) return fail(`Cần cấp ${dish.unlockLevel} để nấu ${dish.name}.`);
  }

  const state = structuredClone(prev);
  if (dishId) state.stoveRecipes[stoveUid] = dishId;
  else delete state.stoveRecipes[stoveUid];
  return succeed(state);
}

export function buyItem(prev: GameState, defId: ItemId, x: number, y: number): ActionResult {
  const def = getItemDef(defId);
  if (levelFromXp(prev.xp) < def.unlockLevel) return fail(`Cần cấp ${def.unlockLevel} để mua ${def.name}.`);
  if (prev.coins < def.price) return fail(`Không đủ xu để mua ${def.name}.`);
  const placementError = checkPlacement(prev, x, y);
  if (placementError) return fail(placementError);

  const state = structuredClone(prev);
  state.coins -= def.price;
  state.items.push({ uid: `i${state.nextUid++}`, defId, x, y });
  return succeed(state);
}

export function moveItem(prev: GameState, uid: string, x: number, y: number): ActionResult {
  if (!findItem(prev, uid)) return fail('Không tìm thấy đồ vật.');
  const placementError = checkPlacement(prev, x, y, uid);
  if (placementError) return fail(placementError);

  const state = structuredClone(prev);
  const item = findItem(state, uid);
  if (!item) return fail('Không tìm thấy đồ vật.');
  item.x = x;
  item.y = y;
  return succeed(state);
}

export function sellItem(prev: GameState, uid: string): ActionResult {
  const item = findItem(prev, uid);
  if (!item) return fail('Không tìm thấy đồ vật.');
  const def = getItemDef(item.defId);
  switch (def.kind) {
    case 'table':
      if (seatedCustomer(prev, uid)) return fail('Khách đang ngồi, chưa bán được bàn.');
      if (prev.bills[uid] !== undefined) return fail('Hãy dọn bàn trước khi bán.');
      break;
    case 'stove':
      if (chefAtStove(prev, uid)) return fail('Đầu bếp đang dùng bếp này.');
      break;
    case 'counter':
      if (itemsOfKind(prev, 'counter').length <= 1) return fail('Nhà hàng cần ít nhất một quầy món.');
      break;
    case 'decor':
      break;
  }

  const state = structuredClone(prev);
  state.items = state.items.filter((it) => it.uid !== uid);
  delete state.stoveRecipes[uid];
  state.coins += sellPrice(def);
  return succeed(state);
}

export function hireStaff(prev: GameState, role: StaffRole): ActionResult {
  const limit = maxStaff(prev);
  if (prev.staff.length >= limit) return fail(`Cấp hiện tại chỉ thuê tối đa ${limit} nhân viên.`);
  const price = staffPrice(prev, role);
  if (prev.coins < price) return fail(`Không đủ xu để thuê ${STAFF_DEFS[role].title.toLowerCase()}.`);

  const state = structuredClone(prev);
  const uid = state.nextUid++;
  const name = STAFF_NAMES[uid % STAFF_NAMES.length] ?? 'Bạn mới';
  const base = { id: `s${uid}`, name, pos: doorPoint(), path: [] };
  state.staff.push(role === 'chef' ? { ...base, role, task: null } : { ...base, role, task: null });
  state.coins -= price;
  return succeed(state);
}

export function fireStaff(prev: GameState, staffId: string): ActionResult {
  if (!prev.staff.some((s) => s.id === staffId)) return fail('Không tìm thấy nhân viên.');
  const state = structuredClone(prev);
  state.staff = state.staff.filter((s) => s.id !== staffId);
  return succeed(state);
}

/** Người chơi tự tay dọn bàn và nhận tiền. */
export function collectTable(prev: GameState, tableUid: string): ActionResult {
  if (prev.bills[tableUid] === undefined) return fail('Bàn này không cần dọn.');
  const state = structuredClone(prev);
  collectBill(state, tableUid);
  return succeed(state);
}
