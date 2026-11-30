import { effectiveBeauty } from '../selectors';
import type { GameState, Hotel, HotelGuest, Housekeeper, Receptionist } from '../state';
import { moveAlong, pick, type GameEvent, type Rng } from '../sim/common';
import {
  CHECKIN_MS,
  CHECKIN_PATIENCE_MS,
  GUEST_SPEED,
  HOTEL_STAFF_DEFS,
  ROOM_CLEAN_MS,
  ROOM_TIERS,
} from './config';
import { hotelLayout, hotelPath, roomById, staffRestSpots, type HotelLayout } from './layout';
import { sendCoupleToSpa } from '../spa/sim';

/** Một bước mô phỏng khách sạn (nếu đã xây). Thay đổi trực tiếp `state`. */
export function stepHotel(state: GameState, dtMs: number, events: GameEvent[]): void {
  const hotel = state.hotel;
  if (!hotel) return;
  const layout = hotelLayout(state.size);
  updateGuests(state, hotel, layout, dtMs, events);
  for (const member of hotel.staff) {
    if (member.role === 'receptionist') updateReceptionist(member, layout, dtMs);
    else updateHousekeeper(state, hotel, member, layout, dtMs);
  }
}

/** Lễ tân đang đứng đúng ở quầy (đã tới nơi). */
export function receptionistOnDuty(hotel: Hotel, layout: HotelLayout): Receptionist | undefined {
  return hotel.staff.find(
    (s): s is Receptionist => s.role === 'receptionist' && s.path.length === 0 && s.pos.x === layout.desk.x && s.pos.y === layout.desk.y,
  );
}

/** Phòng sẵn sàng cho thuê: đã mở, sạch, chưa có khách. */
export function freeRoomIds(hotel: Hotel): string[] {
  return Object.entries(hotel.rooms)
    .filter(([, room]) => !room.dirty && room.guestId === null)
    .map(([id]) => id);
}

// ---------------------------------------------------------------- Khách

/**
 * Cặp đôi ăn no ở nhà hàng thì rủ nhau lên tầng 2 thuê phòng: giữ ngay một phòng trống
 * và bắt đầu đi từ đầu cầu thang. Không có lễ tân / hết phòng thì về thẳng.
 * Trả về `true` nếu cặp đôi lên lầu.
 */
export function sendCoupleUpstairs(state: GameState, rng: Rng): boolean {
  const hotel = state.hotel;
  if (!hotel || !hotel.staff.some((s) => s.role === 'receptionist')) return false;
  const layout = hotelLayout(state.size);
  const rooms = freeRoomIds(hotel).filter((id) => roomById(layout, id));
  if (rooms.length === 0) return false;
  const path = hotelPath(layout, layout.landing, layout.checkin);
  const roomId = pick(rooms, rng);
  const room = hotel.rooms[roomId];
  if (!path || !room) return false;
  const guest: HotelGuest = { id: `h${state.nextUid++}`, roomId, pos: { ...layout.landing }, path, phase: { kind: 'arriving' } };
  hotel.guests.push(guest);
  room.guestId = guest.id;
  return true;
}

function releaseRoom(hotel: Hotel, guest: HotelGuest, dirty: boolean): void {
  const room = hotel.rooms[guest.roomId];
  if (!room || room.guestId !== guest.id) return;
  room.guestId = null;
  if (dirty) room.dirty = true;
}

function leave(hotel: Hotel, guest: HotelGuest, layout: HotelLayout, mood: 'happy' | 'angry'): void {
  guest.phase = { kind: 'leaving', mood };
  guest.path = hotelPath(layout, guest.pos, layout.landing, guest.roomId) ?? [];
  releaseRoom(hotel, guest, mood === 'happy');
}

function updateGuests(state: GameState, hotel: Hotel, layout: HotelLayout, dtMs: number, events: GameEvent[]): void {
  for (const guest of [...hotel.guests]) {
    const { phase } = guest;
    switch (phase.kind) {
      case 'arriving':
        if (moveAlong(guest, GUEST_SPEED, dtMs)) guest.phase = { kind: 'checkin', patienceMs: CHECKIN_PATIENCE_MS, progressMs: 0 };
        break;
      case 'checkin': {
        // Chỉ khách đứng đầu hàng được làm thủ tục; các khách sau chờ (vẫn mất kiên nhẫn).
        const first = hotel.guests.find((g) => g.phase.kind === 'checkin');
        if (first === guest && receptionistOnDuty(hotel, layout)) {
          phase.progressMs += dtMs;
          if (phase.progressMs >= CHECKIN_MS) {
            const slot = roomById(layout, guest.roomId);
            const path = slot && hotelPath(layout, guest.pos, slot.bed, guest.roomId);
            if (!path) {
              leave(hotel, guest, layout, 'angry');
              break;
            }
            guest.path = path;
            guest.phase = { kind: 'to-room' };
          }
          break;
        }
        phase.patienceMs -= dtMs;
        if (phase.patienceMs <= 0) {
          leave(hotel, guest, layout, 'angry');
          events.push({ kind: 'hotel-angry', guestId: guest.id });
        }
        break;
      }
      case 'to-room':
        if (moveAlong(guest, GUEST_SPEED, dtMs)) {
          const room = hotel.rooms[guest.roomId];
          guest.phase = { kind: 'staying', remainingMs: room ? ROOM_TIERS[room.tier].stayMs : 0 };
        }
        break;
      case 'staying': {
        // Cặp đôi đang "bận" trong phòng (treo biển đừng làm phiền) tới lúc trả phòng.
        phase.remainingMs -= dtMs;
        if (phase.remainingMs > 0) break;
        const room = hotel.rooms[guest.roomId];
        if (room) {
          const def = ROOM_TIERS[room.tier];
          const amount = Math.round(def.rate * (1 + Math.max(0, effectiveBeauty(state)) / 100));
          state.coins += amount;
          state.xp += def.xp;
          hotel.checkoutsTotal += 1;
          events.push({ kind: 'room-paid', roomId: guest.roomId, amount });
        }
        leave(hotel, guest, layout, 'happy');
        // Có spa tầng 3 thì rủ nhau lên thư giãn: giữ chỗ ngay, tới nơi sau khi ra tới cầu thang.
        if (sendCoupleToSpa(state, (guest.path.length / GUEST_SPEED) * 1000)) guest.phase = { kind: 'leaving', mood: 'happy', spa: true };
        break;
      }
      case 'leaving':
        if (moveAlong(guest, GUEST_SPEED, dtMs)) hotel.guests = hotel.guests.filter((g) => g.id !== guest.id);
        break;
    }
  }
}

// ---------------------------------------------------------------- Nhân viên

function updateReceptionist(member: Receptionist, layout: HotelLayout, dtMs: number): void {
  const atDesk = member.pos.x === layout.desk.x && member.pos.y === layout.desk.y;
  if (!atDesk && member.path.length === 0) member.path = hotelPath(layout, member.pos, layout.desk) ?? [];
  moveAlong(member, HOTEL_STAFF_DEFS.receptionist.speed, dtMs);
}

/** Phòng bẩn chưa có ai nhận dọn. */
function dirtyRoomsUnclaimed(hotel: Hotel): string[] {
  const claimed = new Set(hotel.staff.flatMap((s) => (s.role === 'housekeeper' && s.task ? [s.task.roomId] : [])));
  return Object.entries(hotel.rooms)
    .filter(([id, room]) => room.dirty && !claimed.has(id))
    .map(([id]) => id);
}

function updateHousekeeper(state: GameState, hotel: Hotel, member: Housekeeper, layout: HotelLayout, dtMs: number): void {
  const speed = HOTEL_STAFF_DEFS.housekeeper.speed;
  const { task } = member;
  if (!task) {
    let best: { roomId: string; path: { x: number; y: number }[] } | null = null;
    for (const roomId of dirtyRoomsUnclaimed(hotel)) {
      const slot = roomById(layout, roomId);
      const path = slot && hotelPath(layout, member.pos, slot.bed, roomId);
      if (path && (!best || path.length < best.path.length)) best = { roomId, path };
    }
    if (best) {
      member.task = { kind: 'to-room', roomId: best.roomId };
      member.path = best.path;
    } else if (member.path.length === 0) {
      goRest(hotel, member, layout);
    }
    moveAlong(member, speed, dtMs);
    return;
  }

  const room = hotel.rooms[task.roomId];
  // Phòng đã được dọn (người chơi tự dọn) thì rảnh tay.
  if (!room?.dirty) {
    member.task = null;
    return;
  }
  if (task.kind === 'to-room') {
    if (moveAlong(member, speed, dtMs)) member.task = { kind: 'cleaning', roomId: task.roomId, remainingMs: ROOM_CLEAN_MS };
    return;
  }
  task.remainingMs -= dtMs;
  if (task.remainingMs > 0) return;
  room.dirty = false;
  state.xp += 1;
  member.task = null;
  // Dọn xong mà chưa có phòng bẩn khác thì về chỗ đứng chờ (bước sau tự nhận việc mới nếu có).
  goRest(hotel, member, layout, task.roomId);
}

/**
 * Về chỗ đứng chờ riêng của mình ở hành lang dọc, tránh đứng trước cửa phòng khách đang
 * "bận". Mỗi buồng phòng một chỗ (theo thứ tự thuê); đông người hơn số chỗ thì đứng chung.
 */
function goRest(hotel: Hotel, member: Housekeeper, layout: HotelLayout, fromRoomId: string | null = null): void {
  const spots = staffRestSpots(layout);
  const index = hotel.staff.filter((s) => s.role === 'housekeeper').indexOf(member);
  const spot = spots[index % Math.max(1, spots.length)];
  if (!spot || (member.pos.x === spot.x && member.pos.y === spot.y)) return;
  member.path = hotelPath(layout, member.pos, spot, fromRoomId) ?? [];
}
