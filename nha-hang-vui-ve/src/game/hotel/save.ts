import { STAFF_NAMES } from '../data';
import { isInside, type GridSize, type Point } from '../grid';
import type { Hotel, HotelGuest, HotelGuestPhase, HotelRoom, HotelStaff, HousekeeperTask } from '../state';
import { isRoomTier } from './config';
import { hotelLayout, roomById } from './layout';

/**
 * Đọc phần khách sạn từ dữ liệu không tin cậy (bản lưu trên máy hoặc gửi lên server).
 * `null`/thiếu = chưa xây. Phần lỗi bị bỏ, phần hợp lệ được giữ; tham chiếu chéo
 * (phòng ↔ khách, nhiệm vụ ↔ phòng) được sửa cho khớp.
 */

type UnknownRecord = Record<string, unknown>;
const isRecord = (v: unknown): v is UnknownRecord => typeof v === 'object' && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === 'string';
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isNonNegativeInt = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

function readPoint(v: unknown, size: GridSize, fallback: Point): Point {
  return isRecord(v) && isFiniteNumber(v.x) && isFiniteNumber(v.y) && isInside(size, Math.round(v.x), Math.round(v.y))
    ? { x: v.x, y: v.y }
    : { ...fallback };
}

function readPath(v: unknown, size: GridSize): Point[] {
  if (!Array.isArray(v)) return [];
  const path: Point[] = [];
  for (const p of v) {
    if (!isRecord(p) || !Number.isInteger(p.x) || !Number.isInteger(p.y) || !isInside(size, p.x as number, p.y as number)) return [];
    path.push({ x: p.x as number, y: p.y as number });
  }
  return path;
}

function readPhase(v: unknown): HotelGuestPhase | null {
  if (!isRecord(v)) return null;
  switch (v.kind) {
    case 'arriving':
    case 'to-room':
      return { kind: v.kind };
    case 'checkin':
      return isFiniteNumber(v.patienceMs) && isFiniteNumber(v.progressMs)
        ? { kind: 'checkin', patienceMs: v.patienceMs, progressMs: v.progressMs }
        : null;
    case 'staying':
      return isFiniteNumber(v.remainingMs) ? { kind: 'staying', remainingMs: v.remainingMs } : null;
    case 'leaving':
      if (v.mood !== 'happy' && v.mood !== 'angry') return null;
      return v.spa === true ? { kind: 'leaving', mood: v.mood, spa: true } : { kind: 'leaving', mood: v.mood };
    default:
      return null;
  }
}

function readTask(v: unknown, rooms: Readonly<Record<string, HotelRoom>>): HousekeeperTask | null {
  if (!isRecord(v) || !isString(v.roomId) || !rooms[v.roomId]?.dirty) return null;
  if (v.kind === 'to-room') return { kind: 'to-room', roomId: v.roomId };
  if (v.kind === 'cleaning' && isFiniteNumber(v.remainingMs)) return { kind: 'cleaning', roomId: v.roomId, remainingMs: v.remainingMs };
  return null;
}

/** `seenIds`: id đã dùng (nhân viên/khách nhà hàng) để không trùng; được bổ sung id của khách sạn. */
export function readHotel(raw: unknown, size: GridSize, seenIds: Set<string>): Hotel | null {
  if (!isRecord(raw)) return null;
  const layout = hotelLayout(size);

  const rooms: Record<string, HotelRoom> = {};
  if (isRecord(raw.rooms)) {
    for (const [id, v] of Object.entries(raw.rooms)) {
      if (!roomById(layout, id) || !isRecord(v) || !isRoomTier(v.tier)) continue;
      rooms[id] = { tier: v.tier, dirty: v.dirty === true, guestId: isString(v.guestId) ? v.guestId : null };
    }
  }

  // Khách hợp lệ: phòng còn mở và phòng đang ghi đúng khách này (trừ khách đang ra về).
  const guests: HotelGuest[] = [];
  for (const v of Array.isArray(raw.guests) ? raw.guests : []) {
    if (!isRecord(v) || !isString(v.id) || seenIds.has(v.id) || !isString(v.roomId)) continue;
    const phase = readPhase(v.phase);
    const room = rooms[v.roomId];
    if (!phase || !room) continue;
    if (phase.kind !== 'leaving' && room.guestId !== v.id) continue;
    seenIds.add(v.id);
    guests.push({ id: v.id, roomId: v.roomId, pos: readPoint(v.pos, size, layout.landing), path: readPath(v.path, size), phase });
  }
  // Phòng ghi khách không còn tồn tại thì trả phòng (khỏi kẹt phòng mãi).
  const active = new Set(guests.filter((g) => g.phase.kind !== 'leaving').map((g) => g.id));
  for (const room of Object.values(rooms)) if (room.guestId && !active.has(room.guestId)) room.guestId = null;

  const staff: HotelStaff[] = [];
  let receptionists = 0;
  for (const v of Array.isArray(raw.staff) ? raw.staff : []) {
    if (!isRecord(v) || !isString(v.id) || seenIds.has(v.id)) continue;
    const base = {
      id: v.id,
      name: isString(v.name) ? v.name : (STAFF_NAMES[0] ?? 'Nhân viên'),
      pos: readPoint(v.pos, size, layout.landing),
      path: readPath(v.path, size),
    };
    if (v.role === 'receptionist' && receptionists === 0) {
      receptionists++;
      staff.push({ ...base, role: 'receptionist' });
    } else if (v.role === 'housekeeper') {
      staff.push({ ...base, role: 'housekeeper', task: readTask(v.task, rooms) });
    } else continue;
    seenIds.add(v.id);
  }

  return {
    rooms,
    guests,
    staff,
    checkoutsTotal: isNonNegativeInt(raw.checkoutsTotal) ? raw.checkoutsTotal : 0,
  };
}
