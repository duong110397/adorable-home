import type { ActionResult } from '../actions';
import { FEMALE_STAFF_NAMES, STAFF_NAMES } from '../data';
import { levelFromXp } from '../levels';
import { maxStaff, staffCount } from '../selectors';
import type { GameState, Hotel, HotelStaffRole } from '../state';
import { HOTEL_BUILD_COST, HOTEL_STAFF_DEFS, HOTEL_UNLOCK_LEVEL, nextTier, ROOM_TIERS } from './config';
import { hotelLayout, hotelPath, roomById } from './layout';

const fail = (error: string): ActionResult => ({ ok: false, error });
const succeed = (state: GameState): ActionResult => ({ ok: true, state });

export function createHotel(): Hotel {
  return { rooms: {}, guests: [], staff: [], checkoutsTotal: 0 };
}

/** Xây tầng 2 (khách sạn). Phòng chưa mở; mở từng phòng bằng `openRoom`. */
export function buildHotel(prev: GameState): ActionResult {
  if (prev.hotel) return fail('Đã có tầng 2 rồi.');
  if (levelFromXp(prev.xp) < HOTEL_UNLOCK_LEVEL) return fail(`Cần cấp ${HOTEL_UNLOCK_LEVEL} để xây tầng 2.`);
  if (prev.coins < HOTEL_BUILD_COST) return fail(`Cần ${HOTEL_BUILD_COST} xu để xây tầng 2.`);
  const state = structuredClone(prev);
  state.coins -= HOTEL_BUILD_COST;
  state.hotel = createHotel();
  return succeed(state);
}

/** Mở một phòng trống (hạng thường). */
export function openRoom(prev: GameState, roomId: string): ActionResult {
  if (!prev.hotel) return fail('Chưa xây tầng 2.');
  if (!roomById(hotelLayout(prev.size), roomId)) return fail('Không tìm thấy phòng.');
  if (prev.hotel.rooms[roomId]) return fail('Phòng này đã mở rồi.');
  const cost = ROOM_TIERS.standard.cost;
  if (prev.coins < cost) return fail(`Cần ${cost} xu để mở phòng.`);
  const state = structuredClone(prev);
  state.coins -= cost;
  state.hotel!.rooms[roomId] = { tier: 'standard', dirty: false, guestId: null };
  return succeed(state);
}

/** Nâng phòng lên hạng kế tiếp. Không nâng khi đang có khách ở. */
/** Nâng hạng phòng, kể cả khi đang có khách: khách trả phòng sẽ trả theo giá hạng mới. */
export function upgradeRoom(prev: GameState, roomId: string): ActionResult {
  const room = prev.hotel?.rooms[roomId];
  if (!room) return fail('Phòng chưa mở.');
  const to = nextTier(room.tier);
  if (!to) return fail('Phòng đã là hạng cao nhất.');
  const cost = ROOM_TIERS[to].cost;
  if (prev.coins < cost) return fail(`Cần ${cost} xu để nâng lên ${ROOM_TIERS[to].name.toLowerCase()}.`);
  const state = structuredClone(prev);
  state.coins -= cost;
  state.hotel!.rooms[roomId] = { ...room, tier: to };
  return succeed(state);
}

/** Người chơi tự tay dọn phòng bẩn. */
export function cleanRoom(prev: GameState, roomId: string): ActionResult {
  const room = prev.hotel?.rooms[roomId];
  if (!room?.dirty) return fail('Phòng này không cần dọn.');
  const state = structuredClone(prev);
  state.hotel!.rooms[roomId] = { ...room, dirty: false };
  state.xp += 1;
  return succeed(state);
}

export function hotelStaffPrice(state: GameState, role: HotelStaffRole): number {
  const count = state.hotel?.staff.filter((s) => s.role === role).length ?? 0;
  return Math.round(HOTEL_STAFF_DEFS[role].basePrice * (1 + 0.5 * Math.max(0, count - 1)));
}

export function hireHotelStaff(prev: GameState, role: HotelStaffRole): ActionResult {
  const def = HOTEL_STAFF_DEFS[role];
  if (!prev.hotel) return fail('Xây tầng 2 trước rồi mới thuê nhân viên khách sạn.');
  const limit = maxStaff(prev);
  if (staffCount(prev) >= limit) return fail(`Cấp hiện tại chỉ thuê tối đa ${limit} nhân viên.`);
  if (def.max !== null && prev.hotel.staff.filter((s) => s.role === role).length >= def.max) {
    return fail(`Khách sạn chỉ cần ${def.max} ${def.title.toLowerCase()}.`);
  }
  const price = hotelStaffPrice(prev, role);
  if (prev.coins < price) return fail(`Không đủ xu để thuê ${def.title.toLowerCase()}.`);

  const state = structuredClone(prev);
  const hotel = state.hotel!;
  const uid = state.nextUid++;
  const layout = hotelLayout(state.size);
  // Lễ tân luôn là nữ.
  const names = role === 'receptionist' ? FEMALE_STAFF_NAMES : STAFF_NAMES;
  const base = { id: `s${uid}`, name: names[uid % names.length] ?? 'Bạn mới', pos: { ...layout.landing }, path: [] };
  if (role === 'receptionist') hotel.staff.push({ ...base, role });
  else hotel.staff.push({ ...base, role, task: null });
  state.coins -= price;
  return succeed(state);
}

export function fireHotelStaff(prev: GameState, staffId: string): ActionResult {
  if (!prev.hotel?.staff.some((s) => s.id === staffId)) return fail('Không tìm thấy nhân viên.');
  const state = structuredClone(prev);
  state.hotel!.staff = state.hotel!.staff.filter((s) => s.id !== staffId);
  return succeed(state);
}

/**
 * Sàn vừa mở rộng: bố cục tầng 2 đổi (toạ độ dời đi). Khách đang ở/đang tới phòng được
 * đặt thẳng vào giường, khách khác về đầu cầu thang làm lại; nhân viên về sảnh nhận việc lại.
 */
export function relayoutHotel(state: GameState): void {
  const hotel = state.hotel;
  if (!hotel) return;
  const layout = hotelLayout(state.size);
  for (const guest of hotel.guests) {
    const slot = roomById(layout, guest.roomId);
    if (slot && (guest.phase.kind === 'staying' || guest.phase.kind === 'to-room')) {
      guest.pos = { ...slot.bed };
      guest.path = [];
      if (guest.phase.kind === 'to-room') guest.phase = { kind: 'staying', remainingMs: ROOM_TIERS[hotel.rooms[guest.roomId]?.tier ?? 'standard'].stayMs };
    } else {
      guest.pos = { ...layout.landing };
      guest.path = guest.phase.kind === 'leaving' ? [] : (hotelPath(layout, layout.landing, layout.checkin) ?? []);
      if (guest.phase.kind === 'checkin') guest.phase = { kind: 'arriving' };
    }
  }
  for (const member of hotel.staff) {
    member.pos = { ...layout.landing };
    member.path = [];
    if (member.role === 'housekeeper') member.task = null;
  }
}
