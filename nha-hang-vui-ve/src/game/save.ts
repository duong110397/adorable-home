import { BASE_SPAWN_MS, MAX_TRASH } from './config';
import { cellsOf, getDish, getItemDef, isDishId, isItemId, STAFF_NAMES, type ItemKind } from './data';
import { BASE_GRID, doorOf, isDoorTile, isInside, MAX_GRID, type GridSize, type Point } from './grid';
import { isExteriorId, isValidSlot, zoneOf, type PlacedExterior } from './exterior';
import { footprintError, occupiedTiles } from './footprint';
import { readHotel } from './hotel/save';
import { readSpa } from './spa/save';
import { readSign } from './sign';
import { relocateInvalidStoves } from './stations';
import {
  SAVE_VERSION,
  isRotation,
  type Customer,
  type CustomerPhase,
  type GameState,
  type PlacedItem,
  type JanitorTask,
  type Staff,
  type StoveJob,
  type Trash,
  type TrashKind,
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
  return isRecord(v) && isString(v.uid) && isItemId(v.defId) && isFiniteNumber(v.x) && isFiniteNumber(v.y);
}

function isStoveJob(v: unknown): v is StoveJob {
  return (
    isRecord(v) &&
    isString(v.customerId) &&
    isDishId(v.dishId) &&
    isFiniteNumber(v.remainingMs) &&
    isFiniteNumber(v.totalMs)
  );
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

function isJanitorTask(v: unknown): v is JanitorTask {
  if (!isRecord(v) || !isString(v.trashId)) return false;
  if (v.kind === 'to-trash') return true;
  return v.kind === 'sweeping' && isFiniteNumber(v.remainingMs);
}

const TRASH_KINDS: readonly TrashKind[] = ['paper', 'peel', 'spill', 'can'];

/** Rác chỉ được nằm trên ô trống hợp lệ, mỗi ô một mẩu, tối đa MAX_TRASH. */
function readTrash(raw: unknown, items: readonly PlacedItem[], size: GridSize): Trash[] {
  if (!Array.isArray(raw)) return [];
  const occupied = occupiedTiles(items);
  const seen = new Set<string>();
  const trash: Trash[] = [];
  for (const v of raw) {
    if (trash.length >= MAX_TRASH) break;
    if (!isRecord(v) || !isString(v.id) || seen.has(v.id) || !isFiniteNumber(v.x) || !isFiniteNumber(v.y)) continue;
    const kind = TRASH_KINDS.find((k) => k === v.kind);
    const key = `${v.x},${v.y}`;
    if (!kind || !isInside(size, v.x, v.y) || isDoorTile(size, v.x, v.y) || occupied.has(key)) continue;
    occupied.add(key);
    seen.add(v.id);
    trash.push({ id: v.id, kind, x: v.x, y: v.y });
  }
  return trash;
}

function isCustomerPhase(v: unknown): v is CustomerPhase {
  if (!isRecord(v)) return false;
  switch (v.kind) {
    case 'arriving':
      return true;
    case 'waiting':
      return isDishId(v.dishId) && isFiniteNumber(v.patienceMs) && (v.readyAt === null || isString(v.readyAt));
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

function readPos(v: unknown, size: GridSize): Point {
  return isPoint(v) && isInside(size, Math.round(v.x), Math.round(v.y)) ? { x: v.x, y: v.y } : doorOf(size);
}

/** Đồ ngoại thất hợp lệ: đúng loại, ô nằm trong mặt tiền, mỗi ô của mỗi khu một món. */
function readExterior(raw: unknown, width: number, seenUids: Set<string>): PlacedExterior[] {
  if (!Array.isArray(raw)) return [];
  const taken = new Set<string>();
  const result: PlacedExterior[] = [];
  for (const v of raw) {
    if (!isRecord(v) || !isString(v.uid) || seenUids.has(v.uid) || !isExteriorId(v.defId) || !Number.isInteger(v.slot)) continue;
    const item: PlacedExterior = { uid: v.uid, defId: v.defId, slot: v.slot as number };
    const zone = zoneOf(item);
    const key = `${zone}:${item.slot}`;
    if (!isValidSlot(zone, item.slot, width) || taken.has(key)) continue;
    taken.add(key);
    seenUids.add(item.uid);
    result.push(item);
  }
  return result;
}

/** Kích thước sàn nằm trong khoảng cho phép; bản lưu cũ chưa có thì dùng kích thước gốc. */
function readSize(v: unknown): GridSize {
  if (!isRecord(v)) return { ...BASE_GRID };
  const clampInt = (value: unknown, min: number, max: number) =>
    Number.isInteger(value) ? Math.min(max, Math.max(min, value as number)) : min;
  return {
    width: clampInt(v.width, BASE_GRID.width, MAX_GRID.width),
    height: clampInt(v.height, BASE_GRID.height, MAX_GRID.height),
  };
}

// ------------------------------------------------------------------ Migration

/** v1: chưa có nhân viên, người chơi tự nấu/lấy món. Giữ xu, XP, đồ đạc; tặng bộ nhân sự khởi đầu. */
function migrateV1(v: UnknownRecord, now: number): UnknownRecord {
  const nextUid = isNonNegativeInt(v.nextUid) ? v.nextUid : 0;
  const door = doorOf(BASE_GRID);
  return {
    version: 2,
    coins: v.coins,
    xp: v.xp,
    items: Array.isArray(v.items) ? v.items : [],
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

/**
 * v2: đầu bếp nấu sẵn món lên quầy. v3 nấu theo order nên bỏ quầy món và khách đang ở
 * trong quán; giữ xu, XP, đồ đạc, nhân viên (cho rảnh tay), bàn chưa dọn.
 */
function migrateV2(v: UnknownRecord): UnknownRecord {
  const staff = Array.isArray(v.staff)
    ? v.staff.map((member: unknown) => (isRecord(member) ? { ...member, task: null, path: [] } : member))
    : [];
  return { ...v, version: 3, staff, customers: [] };
}

/** Giá quầy lúc còn bán trong cửa hàng (v3), để hoàn tiền khi bỏ quầy. */
const LEGACY_COUNTER_PRICES: Readonly<Record<string, number>> = { 'counter-wood': 150, 'counter-glass': 500 };

/**
 * v3: đầu bếp đi lại giữa bếp và quầy. v4 bỏ quầy (hoàn đủ tiền), mỗi đầu bếp đứng một bếp
 * riêng; khách đang trong quán được bỏ vì order cũ không còn khớp.
 */
function migrateV3(v: UnknownRecord): UnknownRecord {
  const items = Array.isArray(v.items) ? v.items : [];
  const refund = items.reduce<number>((sum, item) => {
    const price = isRecord(item) && typeof item.defId === 'string' ? LEGACY_COUNTER_PRICES[item.defId] : undefined;
    return sum + (price ?? 0);
  }, 0);
  const staff = Array.isArray(v.staff)
    ? v.staff.map((member: unknown) => (isRecord(member) ? { ...member, task: null, path: [], stationUid: null } : member))
    : [];
  return {
    ...v,
    version: 4,
    coins: isNonNegativeInt(v.coins) ? v.coins + refund : v.coins,
    items: items.filter((item) => !(isRecord(item) && typeof item.defId === 'string' && item.defId in LEGACY_COUNTER_PRICES)),
    staff,
    customers: [],
  };
}

/** v4: món đang nấu gắn với đầu bếp. v5 gắn với bếp (bếp không người vẫn nấu, chậm gấp đôi). */
function migrateV4(v: UnknownRecord): UnknownRecord {
  const stoveJobs: Record<string, unknown> = {};
  const staff = Array.isArray(v.staff)
    ? v.staff.map((member: unknown) => {
        if (!isRecord(member)) return member;
        const { task, ...rest } = member;
        if (member.role === 'chef' && isString(member.stationUid) && isStoveJob(task)) {
          const { customerId, dishId, remainingMs, totalMs } = task;
          stoveJobs[member.stationUid] = { customerId, dishId, remainingMs, totalMs };
        }
        return member.role === 'chef' ? rest : member;
      })
    : [];
  return { ...v, version: 5, staff, stoveJobs };
}

// ------------------------------------------------------------------ Repair

function uidNumber(uid: string): number {
  const n = Number(uid.slice(1));
  return Number.isInteger(n) ? n : -1;
}

/**
 * Món đang nấu dở theo thời gian nấu cũ (trước khi cân bằng lại) không được lâu hơn
 * thời gian nấu hiện tại của món đó.
 */
function capCookTime(task: StoveJob): StoveJob {
  const maxMs = getDish(task.dishId).cookSeconds * 1000;
  const totalMs = Math.min(task.totalMs, maxMs);
  return { ...task, totalMs, remainingMs: Math.min(task.remainingMs, totalMs) };
}

function readStaff(raw: unknown[], stoves: ReadonlySet<string>, seen: Set<string>, size: GridSize): Staff[] {
  const staff: Staff[] = [];
  const takenStations = new Set<string>();
  for (const v of raw) {
    if (!isRecord(v) || !isString(v.id) || seen.has(v.id)) continue;
    const base = { id: v.id, name: isString(v.name) ? v.name : (STAFF_NAMES[0] ?? 'Nhân viên'), pos: readPos(v.pos, size), path: readPath(v.path) };
    if (v.role === 'chef') {
      // Mỗi bếp chỉ một đầu bếp; bếp không còn thì đầu bếp tự tìm bếp trống khi chơi tiếp.
      const station = isString(v.stationUid) && stoves.has(v.stationUid) && !takenStations.has(v.stationUid) ? v.stationUid : null;
      if (station) takenStations.add(station);
      staff.push({ ...base, role: 'chef', stationUid: station });
    }
    else if (v.role === 'waiter') staff.push({ ...base, role: 'waiter', task: isWaiterTask(v.task) ? v.task : null });
    else if (v.role === 'janitor') staff.push({ ...base, role: 'janitor', task: isJanitorTask(v.task) ? v.task : null });
    else continue;
    seen.add(v.id);
  }
  return staff;
}

function readCustomers(
  raw: unknown[],
  tables: ReadonlyMap<string, number>,
  stoves: ReadonlySet<string>,
  seen: Set<string>,
  size: GridSize,
): Customer[] {
  const customers: Customer[] = [];
  // Mỗi ghế (bàn:chỗ) chỉ một khách đang ngồi; bàn đơn có 1 ghế, bàn đôi 2 ghế.
  const takenSeats = new Set<string>();
  for (const v of raw) {
    if (!isRecord(v) || !isString(v.id) || seen.has(v.id) || !isString(v.tableUid) || !tables.has(v.tableUid)) continue;
    if (!isCustomerPhase(v.phase)) continue;
    // Món để ở bếp không còn tồn tại thì coi như chưa nấu, đầu bếp sẽ nấu lại.
    const phase: CustomerPhase =
      v.phase.kind === 'waiting' && v.phase.readyAt !== null && !stoves.has(v.phase.readyAt)
        ? { ...v.phase, readyAt: null }
        : v.phase;
    const seat = v.seat === 1 && (tables.get(v.tableUid) ?? 1) > 1 ? 1 : 0;
    const seated = v.phase.kind !== 'leaving';
    const seatKey = `${v.tableUid}:${seat}`;
    if (seated && takenSeats.has(seatKey)) continue;
    if (seated) takenSeats.add(seatKey);
    seen.add(v.id);
    const customer: Customer = {
      id: v.id,
      avatar: isString(v.avatar) ? v.avatar : '🧑',
      tableUid: v.tableUid,
      pos: readPos(v.pos, size),
      path: readPath(v.path),
      phase,
    };
    if (seat === 1) customer.seat = 1;
    customers.push(customer);
  }
  return customers;
}

/** Chỉ giữ món đang nấu ở bếp còn tồn tại, cho khách còn chờ, mỗi khách một bếp. */
function readStoveJobs(raw: unknown, stoves: ReadonlySet<string>, customers: readonly Customer[]): Record<string, StoveJob> {
  const jobs: Record<string, StoveJob> = {};
  if (!isRecord(raw)) return jobs;
  const cooking = new Set<string>();
  for (const [stoveUid, job] of Object.entries(raw)) {
    if (!stoves.has(stoveUid) || !isStoveJob(job) || cooking.has(job.customerId)) continue;
    const customer = customers.find((c) => c.id === job.customerId);
    if (customer?.phase.kind !== 'waiting' || customer.phase.readyAt !== null) continue;
    cooking.add(job.customerId);
    const { customerId, dishId, remainingMs, totalMs } = job;
    jobs[stoveUid] = capCookTime({ customerId, dishId, remainingMs, totalMs });
  }
  return jobs;
}

/**
 * Dựng lại GameState từ dữ liệu không tin cậy. Chỉ từ chối khi mất phần cốt lõi
 * (xu, XP, đồ đạc); phần tạm thời bị lỗi (khách, nhiệm vụ) thì bỏ phần lỗi, giữ phần còn lại.
 */
function repair(v: UnknownRecord, now: number): GameState | null {
  if (!isNonNegativeInt(v.coins) || !isNonNegativeInt(v.xp) || !Array.isArray(v.items)) return null;

  const size = readSize(v.size);
  const items: PlacedItem[] = [];
  const uids = new Set<string>();
  for (const raw of v.items) {
    if (!isPlacedItem(raw) || uids.has(raw.uid)) continue;
    const item: PlacedItem = { uid: raw.uid, defId: raw.defId, x: raw.x, y: raw.y };
    // Hướng xoay sai/thiếu thì coi như chưa xoay (bếp không xoay).
    if (isRotation(raw.rotation) && raw.rotation !== 0 && getItemDef(raw.defId).kind !== 'stove') item.rotation = raw.rotation;
    // Mọi ô (đồ 2 ô có 2 ô) phải trong sàn, không chắn cửa, không đè đồ đã đọc.
    if (footprintError(size, items, item)) continue;
    uids.add(raw.uid);
    items.push(item);
  }

  // Bố cục cũ có thể đặt bếp sát tường (không còn chỗ cho đầu bếp đứng phía sau).
  relocateInvalidStoves(items, size);

  let nextUid = Math.max(
    isNonNegativeInt(v.nextUid) ? v.nextUid : 0,
    ...items.map((i) => uidNumber(i.uid) + 1),
  );

  const kindOf = new Map<string, ItemKind>(items.map((i) => [i.uid, getItemDef(i.defId).kind]));
  const uidsOfKind = (kind: ItemKind) => new Set([...kindOf].filter(([, k]) => k === kind).map(([uid]) => uid));
  const tables = uidsOfKind('table');
  const stoves = uidsOfKind('stove');
  // Bàn → số ghế (bàn đôi 2 ghế).
  const tableSeats = new Map(items.filter((i) => tables.has(i.uid)).map((i) => [i.uid, cellsOf(getItemDef(i.defId))] as const));

  const bills: Record<string, number> = {};
  if (isRecord(v.bills)) {
    for (const [uid, amount] of Object.entries(v.bills)) {
      if (tables.has(uid) && isNonNegativeInt(amount)) bills[uid] = amount;
    }
  }

  const seenAgentIds = new Set<string>();
  const staff = readStaff(Array.isArray(v.staff) ? v.staff : [], stoves, seenAgentIds, size);
  const customers = readCustomers(Array.isArray(v.customers) ? v.customers : [], tableSeats, stoves, seenAgentIds, size);
  const stoveJobs = readStoveJobs(v.stoveJobs, stoves, customers);
  const exterior = readExterior(v.exterior, size.width, uids);
  const hotel = readHotel(v.hotel, size, seenAgentIds);
  // Tầng 3 chỉ có khi đã có tầng 2.
  const spa = hotel ? readSpa(v.spa, size, seenAgentIds) : null;
  nextUid = Math.max(nextUid, ...[...seenAgentIds].map((id) => uidNumber(id) + 1), ...exterior.map((e) => uidNumber(e.uid) + 1));

  return {
    version: SAVE_VERSION,
    coins: v.coins,
    xp: v.xp,
    size,
    items,
    stoveJobs,
    staff,
    customers,
    bills,
    trash: readTrash(v.trash, items, size),
    spawnCooldownMs: isFiniteNumber(v.spawnCooldownMs) ? v.spawnCooldownMs : BASE_SPAWN_MS,
    lastUpdatedAt: isFiniteNumber(v.lastUpdatedAt) ? Math.min(v.lastUpdatedAt, now) : now,
    nextUid,
    servedTotal: isNonNegativeInt(v.servedTotal) ? v.servedTotal : 0,
    sign: readSign(v.sign),
    exterior,
    hotel,
    spa,
  };
}

// ------------------------------------------------------------------ Public API

/** Nâng cấp bản lưu cũ và sửa dữ liệu lỗi. Trả về `null` nếu không cứu được. */
export function parseGameState(value: unknown, now: number = Date.now()): GameState | null {
  if (!isRecord(value)) return null;
  let current = value;
  if (current.version === 1) current = migrateV1(current, now);
  if (current.version === 2) current = migrateV2(current);
  if (current.version === 3) current = migrateV3(current);
  if (current.version === 4) current = migrateV4(current);
  // v6 thêm biển hiệu, v7 thêm rác: bản cũ dùng giá trị mặc định (readSign/readTrash tự điền).
  if (current.version === 5) current = { ...current, version: 6 };
  if (current.version === 6) current = { ...current, version: 7 };
  // v8 thêm kích thước sàn và đồ ngoại thất: bản cũ dùng mặc định (readSize/readExterior tự điền).
  if (current.version === 7) current = { ...current, version: 8 };
  // v9 thêm tầng 2 khách sạn: bản cũ là chưa xây (readHotel trả về null).
  if (current.version === 8) current = { ...current, version: 9 };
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
