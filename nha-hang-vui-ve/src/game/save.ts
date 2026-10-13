import { BASE_SPAWN_MS, GRID_HEIGHT, GRID_WIDTH } from './config';
import { getDish, getItemDef, isDishId, isItemId, STAFF_NAMES, type DishId, type ItemKind } from './data';
import { isDoor, isInBounds, type Point } from './grid';
import {
  doorPoint,
  SAVE_VERSION,
  type ChefTask,
  type Customer,
  type CustomerPhase,
  type GameState,
  type PlacedItem,
  type Staff,
  type WaiterTask,
} from './state';

/** Chặn dữ liệu quá lớn (bản lưu thật chỉ vài KB). */
export const MAX_SAVE_CHARS = 1_000_000;

type UnknownRecord = Record<string, unknown>;

const isRecord = (v: unknown): v is UnknownRecord => typeof v === 'object' && v !== null && !Array.isArray(v);
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isNonNegativeInt = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
const isString = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

// ------------------------------------------------------------------ Guards

function isPoint(v: unknown): v is Point {
  return isRecord(v) && isFiniteNumber(v.x) && isFiniteNumber(v.y);
}

function isPlacedItem(v: unknown): v is PlacedItem {
  return isRecord(v) && isString(v.uid) && isItemId(v.defId) && isFiniteNumber(v.x) && isFiniteNumber(v.y) && isInBounds(v.x, v.y);
}

function isChefTask(v: unknown): v is ChefTask {
  if (!isRecord(v)) return false;
  switch (v.kind) {
    case 'to-stove':
      return isString(v.stoveUid);
    case 'cooking':
      return isString(v.stoveUid) && isDishId(v.dishId) && isFiniteNumber(v.remainingMs) && isFiniteNumber(v.totalMs);
    case 'to-counter':
      return isDishId(v.dishId) && isNonNegativeInt(v.servings);
    default:
      return false;
  }
}

function isWaiterTask(v: unknown): v is WaiterTask {
  if (!isRecord(v)) return false;
  switch (v.kind) {
    case 'fetch':
    case 'deliver':
      return isString(v.customerId);
    case 'to-clean':
      return isString(v.tableUid);
    case 'cleaning':
      return isString(v.tableUid) && isFiniteNumber(v.remainingMs);
    default:
      return false;
  }
}

function isCustomerPhase(v: unknown): v is CustomerPhase {
  if (!isRecord(v)) return false;
  switch (v.kind) {
    case 'arriving':
      return true;
    case 'waiting':
      return isDishId(v.dishId) && isFiniteNumber(v.patienceMs);
    case 'eating':
      return isDishId(v.dishId) && isFiniteNumber(v.remainingMs);
    case 'leaving':
      return v.mood === 'happy' || v.mood === 'angry';
    default:
      return false;
  }
}

function readPath(v: unknown): Point[] {
  return Array.isArray(v) && v.every(isPoint) ? v.map((p) => ({ x: p.x, y: p.y })) : [];
}

function readPos(v: unknown): Point {
  return isPoint(v) && isInBounds(Math.round(v.x), Math.round(v.y)) ? { x: v.x, y: v.y } : doorPoint();
}

// ------------------------------------------------------------------ Migration

/** v1: chưa có nhân viên, người chơi tự nấu/lấy món. Giữ xu, XP, đồ đạc, món trên quầy. */
function migrateV1(v: UnknownRecord, now: number): UnknownRecord {
  const counter: Record<string, number> = {};
  if (isRecord(v.counter)) {
    for (const [dishId, count] of Object.entries(v.counter)) {
      if (isDishId(dishId) && isNonNegativeInt(count)) counter[dishId] = count;
    }
  }
  // Món đang nấu dở ở v1 được trả thẳng thành phẩm lên quầy.
  if (isRecord(v.stoveJobs)) {
    for (const job of Object.values(v.stoveJobs)) {
      if (isRecord(job) && isDishId(job.dishId)) {
        counter[job.dishId] = (counter[job.dishId] ?? 0) + getDish(job.dishId).servings;
      }
    }
  }

  const items = Array.isArray(v.items) ? v.items.filter(isPlacedItem) : [];
  const stoveRecipes: Record<string, DishId> = {};
  for (const item of items) {
    if (getItemDef(item.defId).kind === 'stove') stoveRecipes[item.uid] = 'trung-chien';
  }

  const nextUid = isNonNegativeInt(v.nextUid) ? v.nextUid : 0;
  const door = doorPoint();
  return {
    version: SAVE_VERSION,
    coins: v.coins,
    xp: v.xp,
    items,
    stoveRecipes,
    counter,
    // v1 không có nhân viên: tặng lại bộ nhân sự khởi đầu.
    staff: [
      { id: `s${nextUid}`, role: 'chef', name: 'Lan', pos: door, path: [], task: null },
      { id: `s${nextUid + 1}`, role: 'waiter', name: 'Minh', pos: door, path: [], task: null },
    ],
    customers: [],
    bills: {},
    spawnCooldownMs: BASE_SPAWN_MS,
    lastUpdatedAt: now,
    nextUid: nextUid + 2,
    servedTotal: v.servedTotal,
  };
}

// ------------------------------------------------------------------ Repair

function uidNumber(uid: string): number {
  const n = Number(uid.slice(1));
  return Number.isInteger(n) ? n : -1;
}

function firstFreeTile(items: readonly PlacedItem[]): Point | null {
  const taken = new Set(items.map((i) => `${i.x},${i.y}`));
  for (let y = 0; y < GRID_HEIGHT; y++) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      if (!isDoor(x, y) && !taken.has(`${x},${y}`)) return { x, y };
    }
  }
  return null;
}

function readStaff(raw: unknown[], seen: Set<string>): Staff[] {
  const staff: Staff[] = [];
  for (const v of raw) {
    if (!isRecord(v) || !isString(v.id) || seen.has(v.id)) continue;
    const base = { id: v.id, name: isString(v.name) ? v.name : (STAFF_NAMES[0] ?? 'Nhân viên'), pos: readPos(v.pos), path: readPath(v.path) };
    if (v.role === 'chef') staff.push({ ...base, role: 'chef', task: isChefTask(v.task) ? v.task : null });
    else if (v.role === 'waiter') staff.push({ ...base, role: 'waiter', task: isWaiterTask(v.task) ? v.task : null });
    else continue;
    seen.add(v.id);
  }
  return staff;
}

function readCustomers(raw: unknown[], tables: ReadonlySet<string>, seen: Set<string>): Customer[] {
  const customers: Customer[] = [];
  const seatedTables = new Set<string>();
  for (const v of raw) {
    if (!isRecord(v) || !isString(v.id) || seen.has(v.id) || !isString(v.tableUid) || !tables.has(v.tableUid)) continue;
    if (!isCustomerPhase(v.phase)) continue;
    const seated = v.phase.kind !== 'leaving';
    if (seated && seatedTables.has(v.tableUid)) continue;
    if (seated) seatedTables.add(v.tableUid);
    seen.add(v.id);
    customers.push({
      id: v.id,
      avatar: isString(v.avatar) ? v.avatar : '🧑',
      tableUid: v.tableUid,
      pos: readPos(v.pos),
      path: readPath(v.path),
      phase: v.phase,
    });
  }
  return customers;
}

/**
 * Dựng lại GameState từ dữ liệu không tin cậy. Chỉ từ chối khi mất phần cốt lõi
 * (xu, XP, đồ đạc); phần tạm thời bị lỗi (khách, nhiệm vụ) thì bỏ phần lỗi, giữ phần còn lại.
 */
function repair(v: UnknownRecord, now: number): GameState | null {
  if (!isNonNegativeInt(v.coins) || !isNonNegativeInt(v.xp) || !Array.isArray(v.items)) return null;

  const items: PlacedItem[] = [];
  const uids = new Set<string>();
  const positions = new Set<string>();
  for (const raw of v.items) {
    if (!isPlacedItem(raw) || isDoor(raw.x, raw.y)) continue;
    const pos = `${raw.x},${raw.y}`;
    if (uids.has(raw.uid) || positions.has(pos)) continue;
    uids.add(raw.uid);
    positions.add(pos);
    items.push({ uid: raw.uid, defId: raw.defId, x: raw.x, y: raw.y });
  }

  let nextUid = Math.max(
    isNonNegativeInt(v.nextUid) ? v.nextUid : 0,
    ...items.map((i) => uidNumber(i.uid) + 1),
  );

  // Nhà hàng luôn cần ít nhất một quầy món để phục vụ lấy món.
  if (!items.some((i) => getItemDef(i.defId).kind === 'counter')) {
    const tile = firstFreeTile(items);
    if (tile) items.push({ uid: `i${nextUid++}`, defId: 'counter-wood', ...tile });
  }

  const kindOf = new Map<string, ItemKind>(items.map((i) => [i.uid, getItemDef(i.defId).kind]));
  const tables = new Set([...kindOf].filter(([, kind]) => kind === 'table').map(([uid]) => uid));

  const stoveRecipes: Record<string, DishId> = {};
  if (isRecord(v.stoveRecipes)) {
    for (const [uid, dishId] of Object.entries(v.stoveRecipes)) {
      if (kindOf.get(uid) === 'stove' && isDishId(dishId)) stoveRecipes[uid] = dishId;
    }
  }

  const counter: Partial<Record<DishId, number>> = {};
  if (isRecord(v.counter)) {
    for (const [dishId, count] of Object.entries(v.counter)) {
      if (isDishId(dishId) && isNonNegativeInt(count)) counter[dishId] = count;
    }
  }

  const bills: Record<string, number> = {};
  if (isRecord(v.bills)) {
    for (const [uid, amount] of Object.entries(v.bills)) {
      if (tables.has(uid) && isNonNegativeInt(amount)) bills[uid] = amount;
    }
  }

  const seenAgentIds = new Set<string>();
  const staff = readStaff(Array.isArray(v.staff) ? v.staff : [], seenAgentIds);
  const customers = readCustomers(Array.isArray(v.customers) ? v.customers : [], tables, seenAgentIds);
  nextUid = Math.max(nextUid, ...[...seenAgentIds].map((id) => uidNumber(id) + 1));

  return {
    version: SAVE_VERSION,
    coins: v.coins,
    xp: v.xp,
    items,
    stoveRecipes,
    counter,
    staff,
    customers,
    bills,
    spawnCooldownMs: isFiniteNumber(v.spawnCooldownMs) ? v.spawnCooldownMs : BASE_SPAWN_MS,
    lastUpdatedAt: isFiniteNumber(v.lastUpdatedAt) ? Math.min(v.lastUpdatedAt, now) : now,
    nextUid,
    servedTotal: isNonNegativeInt(v.servedTotal) ? v.servedTotal : 0,
  };
}

// ------------------------------------------------------------------ Public API

/** Nâng cấp bản lưu cũ và sửa dữ liệu lỗi. Trả về `null` nếu không cứu được. */
export function parseGameState(value: unknown, now: number = Date.now()): GameState | null {
  if (!isRecord(value)) return null;
  const current = value.version === 1 ? migrateV1(value, now) : value;
  if (current.version !== SAVE_VERSION) return null;
  return repair(current, now);
}

export function deserialize(raw: string, now: number = Date.now()): GameState | null {
  if (raw.length > MAX_SAVE_CHARS) return null;
  try {
    return parseGameState(JSON.parse(raw), now);
  } catch {
    return null;
  }
}

export function exportSave(state: GameState): string {
  return JSON.stringify(state, null, 2);
}
