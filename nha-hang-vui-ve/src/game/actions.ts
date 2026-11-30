import { SELL_REFUND_RATIO, SERVE_XP } from './config';
import { cellsOf, getItemDef, STAFF_DEFS, STAFF_NAMES, upgradesFor, type ItemDef, type ItemId, type StaffRole } from './data';
import { fitRotation, footprintError, itemTiles } from './footprint';
import { BASE_GRID, doorOf, findPath, MAX_GRID, type GridSize, type Point } from './grid';
import { levelFromXp } from './levels';
import {
  blockedTiles,
  chefs,
  findItem,
  itemAt,
  itemsOfKind,
  maxStaff,
  nearestRoute,
  readyDishesAt,
  seatedCustomer,
  seatTile,
  staffCount,
  staffPrice,
} from './selectors';
import { getExteriorDef, isValidSlot, zoneOf, type ExteriorId } from './exterior';
import { relayoutHotel } from './hotel/actions';
import { relayoutSpa } from './spa/actions';
import { collectBill } from './sim/common';
import { removeTrash } from './sim/trash';
import { clampSignX, isSignColor, isSignIcon, normalizeSignText, type Sign } from './sign';
import { layoutError, pickupSpot } from './stations';
import { doorPoint, type GameState, type PlacedItem, type Rotation, type Staff } from './state';

export type ActionResult = { readonly ok: true; readonly state: GameState } | { readonly ok: false; readonly error: string };

const fail = (error: string): ActionResult => ({ ok: false, error });
const succeed = (state: GameState): ActionResult => ({ ok: true, state });

export function sellPrice(def: ItemDef): number {
  return Math.floor(def.price * SELL_REFUND_RATIO);
}

export function buyItem(prev: GameState, defId: ItemId, x: number, y: number): ActionResult {
  const def = getItemDef(defId);
  if (levelFromXp(prev.xp) < def.unlockLevel) return fail(`Cần cấp ${def.unlockLevel} để mua ${def.name}.`);
  if (prev.coins < def.price) return fail(`Không đủ xu để mua ${def.name}.`);
  // Đồ 2 ô: tự xoay cho vừa chỗ (ưu tiên nằm ngang sang phải).
  const probe = { defId, x, y };
  const rotation = fitRotation(prev.size, prev.items, probe);
  if (rotation === null) return fail(footprintError(prev.size, prev.items, probe) ?? 'Vị trí không hợp lệ.');

  const state = structuredClone(prev);
  state.coins -= def.price;
  const item: PlacedItem = { uid: `i${state.nextUid++}`, defId, x, y };
  if (rotation !== 0) item.rotation = rotation;
  state.items.push(item);
  sweepUnder(state, item);
  const stationProblem = layoutError(state);
  if (stationProblem) return fail(stationProblem);
  return succeed(state);
}

/**
 * Dời đồ vật sang ô (x, y). Ô trống thì chuyển tới; ô có đồ 1 ô khác thì hai món đổi chỗ
 * (đồ 2 ô không đổi chỗ, cần đủ ô trống; tự xoay nếu hướng cũ không vừa).
 * Khách đang ngồi đi theo bàn, khách đang đi vào bàn đó thì tìm đường mới.
 */
export function relocateItem(prev: GameState, uid: string, x: number, y: number): ActionResult {
  const source = findItem(prev, uid);
  if (!source) return fail('Không tìm thấy đồ vật.');
  if (source.x === x && source.y === y) return fail('Đồ vật đang ở đúng chỗ này rồi.');

  const state = structuredClone(prev);
  const item = findItem(state, uid);
  if (!item) return fail('Không tìm thấy đồ vật.');
  const other = itemAt(state, x, y);
  const wide = (it: PlacedItem) => cellsOf(getItemDef(it.defId)) > 1;
  const swap = other && other.uid !== uid && !wide(item) && !wide(other) ? other : undefined;
  // Đổi chỗ: món kia sang ô cũ, hai món bỏ qua nhau khi kiểm tra chỗ trống.
  const ignore = new Set([uid, ...(swap ? [swap.uid] : [])]);
  const probe = { defId: item.defId, x, y, rotation: item.rotation };
  const rotation = fitRotation(state.size, state.items, probe, ignore);
  if (rotation === null) return fail(footprintError(state.size, state.items, probe, ignore) ?? 'Vị trí không hợp lệ.');
  if (swap) {
    swap.x = item.x;
    swap.y = item.y;
  }
  item.x = x;
  item.y = y;
  if (rotation === 0) delete item.rotation;
  else item.rotation = rotation;
  sweepUnder(state, item);
  const stationProblem = layoutError(state);
  if (stationProblem) return fail(stationProblem);

  const movedItems = swap ? [item, swap] : [item];
  for (const moved of movedItems) {
    if (getItemDef(moved.defId).kind === 'table') followTable(state, moved);
  }
  rerouteStaff(state, new Set(movedItems.map((m) => m.uid)));
  return succeed(state);
}

/** Đồ vật xoay được: bàn (đổi phía đặt ghế) và đồ trang trí. Bếp cố định mặt trước để phục vụ lấy món. */
export function canRotate(item: Pick<PlacedItem, 'defId'>): boolean {
  return getItemDef(item.defId).kind !== 'stove';
}

/**
 * Xoay đồ vật 90° theo chiều kim đồng hồ. Đồ 1 ô không đổi chỗ chiếm nên không ảnh hưởng
 * đường đi; đồ 2 ô quay quanh ô gốc nên cần ô mới còn trống (bỏ qua hướng bị chặn).
 */
export function rotateItem(prev: GameState, uid: string): ActionResult {
  const source = findItem(prev, uid);
  if (!source) return fail('Không tìm thấy đồ vật.');
  if (!canRotate(source)) return fail('Bếp luôn quay mặt ra phía trước để phục vụ lấy món, không xoay được.');
  const state = structuredClone(prev);
  const item = findItem(state, uid);
  if (!item) return fail('Không tìm thấy đồ vật.');
  const wide = cellsOf(getItemDef(item.defId)) > 1;
  const next = (((item.rotation ?? 0) + 1) % 4) as Rotation;
  const rotation = wide ? fitRotation(state.size, state.items, { ...item, rotation: next }, new Set([uid])) : next;
  if (rotation === null || (wide && rotation === (item.rotation ?? 0))) return fail('Không đủ chỗ trống để xoay món này.');
  if (rotation === 0) delete item.rotation;
  else item.rotation = rotation;
  if (wide) {
    sweepUnder(state, item);
    const stationProblem = layoutError(state);
    if (stationProblem) return fail(stationProblem);
    if (getItemDef(item.defId).kind === 'table') followTable(state, item);
    rerouteStaff(state, new Set([uid]));
  }
  return succeed(state);
}

/** Đồ vật nhân viên đang làm việc cùng, và cách đứng: ô cố định quanh bếp hoặc cạnh bàn. */
function staffTarget(state: GameState, member: Staff): { item: PlacedItem; spot: Point | null } | null {
  if (member.role === 'chef') {
    // Đầu bếp đứng ngay trong ô bếp.
    const stove = member.stationUid ? findItem(state, member.stationUid) : undefined;
    return stove ? { item: stove, spot: { x: stove.x, y: stove.y } } : null;
  }
  // Rác không bị dời theo đồ vật nên nhân viên vệ sinh không cần đổi đường.
  if (member.role === 'janitor') return null;
  const { task } = member;
  if (!task) return null;
  switch (task.kind) {
    case 'fetch': {
      const customer = state.customers.find((c) => c.id === task.customerId);
      const stoveUid = customer?.phase.kind === 'waiting' ? customer.phase.readyAt : null;
      const stove = stoveUid ? findItem(state, stoveUid) : undefined;
      return stove ? { item: stove, spot: pickupSpot(stove) } : null;
    }
    case 'deliver': {
      const customer = state.customers.find((c) => c.id === task.customerId);
      const table = customer && findItem(state, customer.tableUid);
      return table ? { item: table, spot: null } : null;
    }
    case 'to-clean':
    case 'cleaning': {
      // Dọn bàn thì đứng trong ô bàn.
      const table = findItem(state, task.tableUid);
      return table ? { item: table, spot: { x: table.x, y: table.y } } : null;
    }
  }
}

/** Nhân viên đang tới (hoặc đứng cạnh) đồ vật vừa bị dời thì tìm đường tới chỗ mới. */
function rerouteStaff(state: GameState, movedUids: ReadonlySet<string>): void {
  const blocked = blockedTiles(state);
  for (const member of state.staff) {
    const target = staffTarget(state, member);
    if (!target || !movedUids.has(target.item.uid)) continue;
    const path = target.spot
      ? findPath(blocked, member.pos, target.spot, 'enter')
      : (nearestRoute(state, member.pos, [target.item])?.path ?? null);
    if (path) member.path = path;
  }
}

function followTable(state: GameState, table: PlacedItem): void {
  const blocked = blockedTiles(state);
  for (const customer of state.customers) {
    if (customer.tableUid !== table.uid) continue;
    const seat = seatTile(table, customer.seat);
    if (customer.phase.kind === 'waiting' || customer.phase.kind === 'eating') {
      customer.pos = { ...seat };
      customer.path = [];
    } else if (customer.phase.kind === 'arriving') {
      customer.path = findPath(blocked, customer.pos, seat, 'enter') ?? [];
      // Không có đường tới bàn mới: cho khách ngồi luôn để không kẹt giữa sàn.
      if (customer.path.length === 0) customer.pos = { ...seat };
    }
  }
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
      if (prev.stoveJobs[uid]) return fail('Bếp đang nấu, hãy đợi nấu xong.');
      if (readyDishesAt(prev, uid).length > 0) return fail('Còn món chờ phục vụ lấy ở bếp này.');
      break;
    case 'decor':
      break;
  }

  const state = structuredClone(prev);
  state.items = state.items.filter((it) => it.uid !== uid);
  state.coins += sellPrice(def);
  return succeed(state);
}

export function hireStaff(prev: GameState, role: StaffRole): ActionResult {
  const limit = maxStaff(prev);
  if (staffCount(prev) >= limit) return fail(`Cấp hiện tại chỉ thuê tối đa ${limit} nhân viên.`);
  const price = staffPrice(prev, role);
  if (prev.coins < price) return fail(`Không đủ xu để thuê ${STAFF_DEFS[role].title.toLowerCase()}.`);

  if (role === 'chef' && chefs(prev).length >= itemsOfKind(prev, 'stove').length) {
    return fail('Mỗi đầu bếp cần một bếp riêng: hãy mua thêm bếp trước.');
  }

  const state = structuredClone(prev);
  const uid = state.nextUid++;
  const name = STAFF_NAMES[uid % STAFF_NAMES.length] ?? 'Bạn mới';
  const base = { id: `s${uid}`, name, pos: doorPoint(state), path: [] };
  // Đầu bếp mới tự nhận bếp trống gần nhất ở bước mô phỏng kế tiếp.
  if (role === 'chef') state.staff.push({ ...base, role, stationUid: null });
  else if (role === 'waiter') state.staff.push({ ...base, role, task: null });
  else state.staff.push({ ...base, role, task: null });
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
  if (seatedCustomer(prev, tableUid)) return fail('Khách vẫn đang ngồi, đợi ăn xong rồi dọn.');
  const state = structuredClone(prev);
  collectBill(state, tableUid);
  return succeed(state);
}

/** Sửa biển hiệu: tên, màu, biểu tượng và/hoặc vị trí trên mặt tiền. */
export function updateSign(prev: GameState, changes: Partial<Record<keyof Sign, unknown>>): ActionResult {
  const next: Sign = { ...prev.sign };
  if (changes.text !== undefined) {
    if (typeof changes.text !== 'string') return fail('Tên biển hiệu không hợp lệ.');
    const text = normalizeSignText(changes.text);
    if (!text) return fail('Hãy đặt tên cho biển hiệu.');
    next.text = text;
  }
  if (changes.color !== undefined) {
    if (!isSignColor(changes.color)) return fail('Màu biển hiệu không hợp lệ.');
    next.color = changes.color;
  }
  if (changes.icon !== undefined) {
    if (!isSignIcon(changes.icon)) return fail('Biểu tượng không hợp lệ.');
    next.icon = changes.icon;
  }
  if (changes.x !== undefined) {
    if (typeof changes.x !== 'number' || !Number.isFinite(changes.x)) return fail('Vị trí biển hiệu không hợp lệ.');
    next.x = clampSignX(changes.x);
  }
  const state = structuredClone(prev);
  state.sign = next;
  return succeed(state);
}

/** Đặt đồ lên ô có rác thì rác được dọn luôn (mọi ô của đồ). */
function sweepUnder(state: GameState, item: PlacedItem): void {
  for (const p of itemTiles(item)) {
    const trash = state.trash.find((t) => t.x === p.x && t.y === p.y);
    if (trash) removeTrash(state, trash.id);
  }
}

/** Người chơi tự tay nhặt rác. */
export function pickUpTrash(prev: GameState, trashId: string): ActionResult {
  if (!prev.trash.some((t) => t.id === trashId)) return fail('Rác này đã được dọn.');
  const state = structuredClone(prev);
  removeTrash(state, trashId);
  state.xp += SERVE_XP;
  return succeed(state);
}

// ------------------------------------------------------------------ Mở rộng nhà hàng

export type ExpandAxis = 'width' | 'height';

/** Giá tăng dần theo tổng số lần đã mở rộng (cả ngang lẫn dọc), làm tròn 50 xu. */
export function expansionCost(size: GridSize): number {
  const done = size.width - BASE_GRID.width + (size.height - BASE_GRID.height);
  return Math.round((400 * 1.35 ** done) / 50) * 50;
}

export const canExpand = (size: GridSize, axis: ExpandAxis): boolean => size[axis] < MAX_GRID[axis];

/**
 * Thêm 1 cột (ngang, bên phải) hoặc 1 hàng (dọc, phía dưới). Đồ đạc giữ nguyên chỗ;
 * mở rộng theo chiều dọc thì cửa ra vào dời xuống hàng mới ở góc dưới bên trái.
 */
export function expandRestaurant(prev: GameState, axis: ExpandAxis): ActionResult {
  if (!canExpand(prev.size, axis)) return fail(axis === 'width' ? 'Nhà hàng đã rộng tối đa.' : 'Nhà hàng đã sâu tối đa.');
  const cost = expansionCost(prev.size);
  if (prev.coins < cost) return fail(`Cần ${cost} xu để mở rộng nhà hàng.`);

  const state = structuredClone(prev);
  state.coins -= cost;
  state.size = { ...state.size, [axis]: state.size[axis] + 1 };

  if (axis === 'height') {
    // Khách đang ra về đi tới cửa mới.
    const grid = blockedTiles(state);
    const door = doorOf(state.size);
    for (const customer of state.customers) {
      if (customer.phase.kind === 'leaving') customer.path = findPath(grid, customer.pos, door, 'enter') ?? [];
    }
  }
  // Tầng 2 rộng theo tầng 1: bố cục phòng đổi, sắp lại khách và nhân viên khách sạn.
  relayoutHotel(state);
  relayoutSpa(state);
  return succeed(state);
}

// ------------------------------------------------------------------ Ngoại thất

export function buyExterior(prev: GameState, defId: ExteriorId, slot: number): ActionResult {
  const def = getExteriorDef(defId);
  if (levelFromXp(prev.xp) < def.unlockLevel) return fail(`Cần cấp ${def.unlockLevel} để mua ${def.name}.`);
  if (prev.coins < def.price) return fail(`Không đủ xu để mua ${def.name}.`);
  if (!isValidSlot(def.zone, slot, prev.size.width)) {
    return fail(def.zone === 'ground' && slot === 0 ? 'Chừa lối đi trước cửa ra vào.' : 'Vị trí không hợp lệ.');
  }
  if (prev.exterior.some((item) => item.slot === slot && zoneOf(item) === def.zone)) return fail('Chỗ này đã có đồ trang trí.');

  const state = structuredClone(prev);
  state.coins -= def.price;
  state.exterior.push({ uid: `e${state.nextUid++}`, defId, slot });
  return succeed(state);
}

/** Dời đồ ngoại thất sang ô khác cùng khu; ô đã có đồ thì hai món đổi chỗ. */
export function moveExterior(prev: GameState, uid: string, slot: number): ActionResult {
  const item = prev.exterior.find((e) => e.uid === uid);
  if (!item) return fail('Không tìm thấy đồ trang trí.');
  const zone = zoneOf(item);
  if (!isValidSlot(zone, slot, prev.size.width)) {
    return fail(zone === 'ground' && slot === 0 ? 'Chừa lối đi trước cửa ra vào.' : 'Vị trí không hợp lệ.');
  }
  if (item.slot === slot) return fail('Đồ trang trí đang ở đúng chỗ này rồi.');

  const state = structuredClone(prev);
  const moving = state.exterior.find((e) => e.uid === uid);
  const other = state.exterior.find((e) => e.uid !== uid && e.slot === slot && zoneOf(e) === zone);
  if (!moving) return fail('Không tìm thấy đồ trang trí.');
  if (other) other.slot = moving.slot;
  moving.slot = slot;
  return succeed(state);
}

export function sellExterior(prev: GameState, uid: string): ActionResult {
  const item = prev.exterior.find((e) => e.uid === uid);
  if (!item) return fail('Không tìm thấy đồ trang trí.');
  const state = structuredClone(prev);
  state.exterior = state.exterior.filter((e) => e.uid !== uid);
  state.coins += Math.floor(getExteriorDef(item.defId).price * SELL_REFUND_RATIO);
  return succeed(state);
}

// ------------------------------------------------------------------ Nâng cấp (thay thế bằng đồ cao cấp hơn)

/** Giá phải trả để thay `from` bằng `to`: giá món mới trừ đi phần thu lại của món cũ. */
export function upgradeCost(from: ItemDef, to: ItemDef): number {
  return Math.max(0, to.price - sellPrice(from));
}

/**
 * Thay bàn/bếp bằng loại cao cấp hơn ngay tại chỗ. Giữ nguyên uid nên khách đang ngồi,
 * tiền chờ dọn, món đang nấu, đầu bếp đứng bếp đều không bị ảnh hưởng.
 */
export function upgradeItem(prev: GameState, uid: string, toId: ItemId): ActionResult {
  const item = findItem(prev, uid);
  if (!item) return fail('Không tìm thấy đồ vật.');
  const from = getItemDef(item.defId);
  const to = getItemDef(toId);
  if (!upgradesFor(item.defId).some((d) => d.id === toId)) {
    return fail(`Chỉ thay ${from.name} bằng loại cao cấp hơn.`);
  }
  if (levelFromXp(prev.xp) < to.unlockLevel) return fail(`Cần cấp ${to.unlockLevel} để dùng ${to.name}.`);
  const cost = upgradeCost(from, to);
  if (prev.coins < cost) return fail(`Cần ${cost} xu để nâng cấp lên ${to.name}.`);

  const state = structuredClone(prev);
  // Giữ nguyên vị trí và hướng xoay, chỉ đổi loại đồ.
  state.items = state.items.map((it) => (it.uid === uid ? { ...it, defId: toId } : it));
  state.coins -= cost;
  return succeed(state);
}
