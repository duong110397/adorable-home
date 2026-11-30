import { FEMALE_STAFF_NAMES, MALE_STAFF_NAMES } from '../data';
import { isInside, type GridSize, type Point } from '../grid';
import { hotelLayout } from '../hotel/layout';
import type { Spa, SpaCabin, SpaGuest, SpaGuestPhase, Therapist, TherapistTask } from '../state';
import { isSpaTier, isTherapistGender } from './config';
import { suiteById } from './layout';

/**
 * Đọc phần spa từ dữ liệu không tin cậy (bản lưu trên máy hoặc gửi lên server).
 * `null`/thiếu = chưa xây. Phần lỗi bị bỏ, phần hợp lệ được giữ; tham chiếu chéo
 * (phòng ↔ khách, việc ↔ phòng) được sửa cho khớp.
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

function readPhase(v: unknown): SpaGuestPhase | null {
  if (!isRecord(v)) return null;
  switch (v.kind) {
    case 'to-cabin':
    case 'to-tub':
      return { kind: v.kind };
    case 'bathing':
      return isFiniteNumber(v.remainingMs) ? { kind: 'bathing', remainingMs: v.remainingMs } : null;
    case 'climbing':
      return isFiniteNumber(v.remainingMs) ? { kind: 'climbing', remainingMs: v.remainingMs } : null;
    case 'waiting':
      return isFiniteNumber(v.patienceMs) ? { kind: 'waiting', patienceMs: v.patienceMs } : null;
    case 'massage':
      return isFiniteNumber(v.remainingMs) ? { kind: 'massage', remainingMs: v.remainingMs } : null;
    case 'leaving':
      return v.mood === 'happy' || v.mood === 'angry' ? { kind: 'leaving', mood: v.mood } : null;
    default:
      return null;
  }
}

function readTask(v: unknown, cabins: Readonly<Record<string, SpaCabin>>): TherapistTask | null {
  if (!isRecord(v) || !isString(v.cabinId)) return null;
  const cabin = cabins[v.cabinId];
  if (!cabin) return null;
  switch (v.kind) {
    case 'to-massage':
    case 'massaging':
      return cabin.guestId ? { kind: v.kind, cabinId: v.cabinId } : null;
    case 'to-towels':
      return cabin.dirty ? { kind: 'to-towels', cabinId: v.cabinId } : null;
    case 'towels':
      return cabin.dirty && isFiniteNumber(v.remainingMs) ? { kind: 'towels', cabinId: v.cabinId, remainingMs: v.remainingMs } : null;
    default:
      return null;
  }
}

/** `seenIds`: id đã dùng ở các tầng khác để không trùng; được bổ sung id của spa. */
export function readSpa(raw: unknown, size: GridSize, seenIds: Set<string>): Spa | null {
  if (!isRecord(raw)) return null;
  const layout = hotelLayout(size);

  const cabins: Record<string, SpaCabin> = {};
  if (isRecord(raw.cabins)) {
    for (const [id, v] of Object.entries(raw.cabins)) {
      if (!suiteById(layout, id) || !isRecord(v) || !isSpaTier(v.tier)) continue;
      cabins[id] = { tier: v.tier, dirty: v.dirty === true, guestId: isString(v.guestId) ? v.guestId : null };
    }
  }

  // Khách hợp lệ: phòng còn mở và phòng đang ghi đúng khách này (trừ khách đang ra về).
  const guests: SpaGuest[] = [];
  for (const v of Array.isArray(raw.guests) ? raw.guests : []) {
    if (!isRecord(v) || !isString(v.id) || seenIds.has(v.id) || !isString(v.cabinId)) continue;
    const phase = readPhase(v.phase);
    const cabin = cabins[v.cabinId];
    if (!phase || !cabin) continue;
    if (phase.kind !== 'leaving' && cabin.guestId !== v.id) continue;
    seenIds.add(v.id);
    const guest: SpaGuest = { id: v.id, cabinId: v.cabinId, pos: readPoint(v.pos, size, layout.landing), path: readPath(v.path, size), phase };
    if (v.special === true) guest.special = true;
    guests.push(guest);
  }
  // Phòng ghi khách không còn tồn tại thì trả phòng (khỏi kẹt phòng mãi).
  const active = new Set(guests.filter((g) => g.phase.kind !== 'leaving').map((g) => g.id));
  for (const cabin of Object.values(cabins)) if (cabin.guestId && !active.has(cabin.guestId)) cabin.guestId = null;

  const staff: Therapist[] = [];
  for (const v of Array.isArray(raw.staff) ? raw.staff : []) {
    if (!isRecord(v) || !isString(v.id) || seenIds.has(v.id) || v.role !== 'therapist') continue;
    seenIds.add(v.id);
    // Bản lưu cũ chưa có giới tính: mặc định là nữ.
    const gender = isTherapistGender(v.gender) ? v.gender : 'female';
    staff.push({
      id: v.id,
      role: 'therapist',
      gender,
      name: isString(v.name) ? v.name : ((gender === 'female' ? FEMALE_STAFF_NAMES : MALE_STAFF_NAMES)[0] ?? 'Nhân viên'),
      pos: readPoint(v.pos, size, layout.landing),
      path: readPath(v.path, size),
      task: readTask(v.task, cabins),
    });
  }

  return {
    cabins,
    guests,
    staff,
    visitsTotal: isNonNegativeInt(raw.visitsTotal) ? raw.visitsTotal : 0,
    specialService: raw.specialService === true,
  };
}
