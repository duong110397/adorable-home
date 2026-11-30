import { describe, expect, it } from 'vitest';
import { expandRestaurant, type ActionResult } from '../actions';
import { advance } from '../engine';
import { parseGameState } from '../save';
import { createInitialState, type GameState } from '../state';
import { buildHotel, cleanRoom, fireHotelStaff, hireHotelStaff, openRoom, upgradeRoom } from './actions';
import { HOTEL_BUILD_COST, ROOM_TIERS } from './config';
import { sendCoupleUpstairs } from './sim';
import { hotelLayout, hotelPath, roomAt, roomById, staffRestSpots } from './layout';

const T0 = 1_000_000;
const rich = (): GameState => ({ ...createInitialState(T0), coins: 1_000_000, xp: 1_000_000 });

function unwrap(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

/** Khách sạn đã xây, có lễ tân, mở sẵn một phòng; nhà hàng không có bàn để khỏi lẫn khách. */
function readyHotel(roomId = '0-0'): GameState {
  let state = unwrap(buildHotel(rich()));
  state = unwrap(openRoom(state, roomId));
  state = unwrap(hireHotelStaff(state, 'receptionist'));
  return { ...state, items: state.items.filter((i) => !i.defId.startsWith('table')) };
}

/** Một cặp đôi vừa ăn no ở nhà hàng lên lầu thuê phòng. */
function withCouple(state: GameState): GameState {
  const next = structuredClone(state);
  if (!sendCoupleUpstairs(next, () => 0.5)) throw new Error('Cặp đôi không lên được');
  return next;
}

describe('bố cục tầng 2', () => {
  it('chia phòng 2×3 theo dải, mã phòng ổn định khi mở rộng sàn', () => {
    const small = hotelLayout({ width: 10, height: 7 });
    expect(small.rooms.map((r) => r.id)).toEqual(['0-0', '0-1', '0-2', '0-3', '1-0', '1-1', '1-2', '1-3']);
    expect(roomById(small, '0-0')).toMatchObject({ x: 2, y: 3, width: 2, height: 3, door: { x: 2, y: 5 }, bed: { x: 3, y: 3 } });
    // Dải trên cùng chỉ còn 2 hàng.
    expect(roomById(small, '1-0')).toMatchObject({ y: 0, height: 2 });

    const wider = hotelLayout({ width: 11, height: 7 });
    expect(roomById(wider, '0-3')?.width).toBe(3);
    expect(hotelLayout({ width: 12, height: 7 }).rooms.some((r) => r.id === '0-4')).toBe(true);
  });

  it('ra vào phòng chỉ qua cửa, không xuyên vách (kể cả từ hành lang ngay sát vách)', () => {
    const layout = hotelLayout({ width: 16, height: 12 });
    /** Mỗi lần đổi giữa trong/ngoài phòng phải là bước cửa ↔ ô hành lang dưới cửa. */
    const crossesOnlyAtDoor = (from: { x: number; y: number }, path: { x: number; y: number }[]) => {
      let prev = from;
      for (const p of path) {
        const a = roomAt(layout, prev.x, prev.y);
        const b = roomAt(layout, p.x, p.y);
        if (a !== b) {
          const room = (a ?? b)!;
          const inside = a ? prev : p;
          const outside = a ? p : prev;
          expect(inside, `${room.id}: vào phòng không qua cửa`).toEqual(room.door);
          expect(outside).toEqual({ x: room.door.x, y: room.door.y + 1 });
        }
        prev = p;
      }
    };
    for (const room of layout.rooms) {
      // Đứng ở hành lang sát vách trên (nếu có) hoặc từ phòng khác: vẫn phải vòng qua cửa.
      const starts = [layout.landing, { x: room.x + room.width - 1, y: room.y - 1 }].filter(
        (p) => p.y >= 0 && layout.walkable.has(`${p.x},${p.y}`),
      );
      for (const start of starts) {
        const path = hotelPath(layout, start, room.bed, room.id);
        expect(path, room.id).not.toBeNull();
        crossesOnlyAtDoor(start, path!);
      }
      for (const other of layout.rooms.filter((r) => r.id !== room.id).slice(0, 3)) {
        const path = hotelPath(layout, other.bed, room.bed, room.id);
        expect(path, `${other.id} → ${room.id}`).not.toBeNull();
        crossesOnlyAtDoor(other.bed, path!);
      }
    }
  });

  it('mọi phòng đi tới được từ đầu cầu thang; hành lang không xuyên qua phòng khác', () => {
    const layout = hotelLayout({ width: 16, height: 12 });
    for (const room of layout.rooms) {
      const path = hotelPath(layout, layout.landing, room.bed, room.id);
      expect(path, room.id).not.toBeNull();
      for (const p of path ?? []) {
        const other = roomAt(layout, p.x, p.y);
        expect(other === undefined || other.id === room.id).toBe(true);
      }
    }
  });
});

describe('thao tác khách sạn', () => {
  it('xây tầng 2 cần cấp và xu, chỉ xây một lần', () => {
    const poor = { ...createInitialState(T0), xp: 1_000_000, coins: HOTEL_BUILD_COST - 1 };
    expect(buildHotel(poor).ok).toBe(false);
    expect(buildHotel({ ...rich(), xp: 0 }).ok).toBe(false);
    const built = unwrap(buildHotel(rich()));
    expect(built.coins).toBe(1_000_000 - HOTEL_BUILD_COST);
    expect(buildHotel(built).ok).toBe(false);
  });

  it('mở phòng, nâng hạng tới VIP, nâng được cả khi đang có khách', () => {
    let state = unwrap(openRoom(unwrap(buildHotel(rich())), '0-1'));
    expect(state.hotel?.rooms['0-1']?.tier).toBe('standard');
    expect(openRoom(state, '0-1').ok).toBe(false);
    expect(openRoom(state, 'khong-co').ok).toBe(false);
    state = unwrap(upgradeRoom(state, '0-1'));
    state = unwrap(upgradeRoom(state, '0-1'));
    expect(state.hotel?.rooms['0-1']?.tier).toBe('vip');
    expect(upgradeRoom(state, '0-1').ok).toBe(false);

    state.hotel!.rooms['0-1']!.guestId = 'h1';
    state.hotel!.rooms['0-1']!.tier = 'standard';
    const upgraded = unwrap(upgradeRoom(state, '0-1'));
    expect(upgraded.hotel!.rooms['0-1']).toMatchObject({ tier: 'double', guestId: 'h1' });
  });

  it('chỉ một lễ tân; nhân viên khách sạn tính chung giới hạn theo cấp', () => {
    let state = unwrap(hireHotelStaff(unwrap(buildHotel(rich())), 'receptionist'));
    expect(hireHotelStaff(state, 'receptionist').ok).toBe(false);
    state = unwrap(hireHotelStaff(state, 'housekeeper'));
    const housekeeper = state.hotel!.staff.find((s) => s.role === 'housekeeper')!;
    state = unwrap(fireHotelStaff(state, housekeeper.id));
    expect(state.hotel!.staff).toHaveLength(1);

    const lowLevel = { ...unwrap(buildHotel(rich())), xp: 0 };
    const full = { ...lowLevel, staff: [...lowLevel.staff, ...lowLevel.staff.map((s) => ({ ...s, id: `${s.id}x` }))] };
    expect(hireHotelStaff(full, 'housekeeper').ok).toBe(false);
  });

  it('không thuê nhân viên khách sạn khi chưa xây tầng 2', () => {
    expect(hireHotelStaff(rich(), 'receptionist').ok).toBe(false);
  });
});

describe('vòng chơi khách sạn', () => {
  it('khách đến, làm thủ tục, ở, trả tiền, phòng bẩn; buồng phòng dọn sạch', () => {
    let state = withCouple(unwrap(hireHotelStaff(readyHotel(), 'housekeeper')));
    const coins = state.coins;
    const events: string[] = [];
    let sawStaying = false;
    let t = T0;
    for (let i = 0; i < 2_000 && state.hotel!.checkoutsTotal === 0; i++) {
      t += 1_000;
      const result = advance(state, t, () => 0.5);
      state = result.state;
      events.push(...result.events.map((e) => e.kind));
      if (state.hotel!.guests.some((g) => g.phase.kind === 'staying')) sawStaying = true;
    }
    expect(sawStaying).toBe(true);
    expect(state.hotel!.checkoutsTotal).toBe(1);
    expect(events).toContain('room-paid');
    expect(state.coins).toBeGreaterThanOrEqual(coins + ROOM_TIERS.standard.rate);

    // Buồng phòng dọn xong trong vài chục giây.
    for (let i = 0; i < 60 && state.hotel!.rooms['0-0']!.dirty; i++) state = advance(state, (t += 1_000), () => 0.9).state;
    expect(state.hotel!.rooms['0-0']).toMatchObject({ dirty: false });
  });

  it('không có lễ tân hoặc hết phòng thì cặp đôi không lên lầu', () => {
    const noDesk = unwrap(openRoom(unwrap(buildHotel(rich())), '0-0'));
    expect(sendCoupleUpstairs(structuredClone(noDesk), () => 0.5)).toBe(false);
    const full = withCouple(readyHotel());
    expect(sendCoupleUpstairs(full, () => 0.5)).toBe(false);
    expect(full.hotel!.guests).toHaveLength(1);
  });

  it('khách sạn không tự có khách: chỉ đón cặp đôi vừa ăn no ở nhà hàng', () => {
    const idle = advance(readyHotel(), T0 + 60_000, () => 0.5).state;
    expect(idle.hotel!.guests).toHaveLength(0);

    let state = unwrap(hireHotelStaff(unwrap(openRoom(unwrap(buildHotel(rich())), '0-0')), 'receptionist'));
    state = {
      ...state,
      spawnCooldownMs: 1e9,
      customers: [
        { id: 'c50', avatar: '🧑', tableUid: 'i3', pos: { x: 3, y: 3 }, path: [], phase: { kind: 'eating', dishId: 'trung-chien', remainingMs: 100 } },
      ],
    };
    const after = advance(state, T0 + 500, () => 0.5).state;
    expect(after.customers[0]).toMatchObject({ upstairs: true, phase: { kind: 'leaving', mood: 'happy' } });
    expect(after.hotel!.guests).toHaveLength(1);
    expect(after.hotel!.rooms['0-0']!.guestId).toBe(after.hotel!.guests[0]!.id);
  });

  it('lễ tân bị cho nghỉ giữa chừng: khách chờ ở quầy rồi bực bỏ về, phòng được trả', () => {
    let state = withCouple(readyHotel());
    let t = T0;
    for (let i = 0; i < 200 && !state.hotel!.guests.some((g) => g.phase.kind === 'checkin'); i++) {
      state = advance(state, (t += 200), () => 0.5).state;
    }
    const waiting = state.hotel!.guests.find((g) => g.phase.kind === 'checkin');
    expect(waiting).toBeDefined();
    if (waiting?.phase.kind === 'checkin') waiting.phase.progressMs = 0;
    const receptionist = state.hotel!.staff.find((s) => s.role === 'receptionist')!;
    state = unwrap(fireHotelStaff(state, receptionist.id));
    const result = advance(state, t + 60_000, () => 0.5);
    expect(result.events.some((e) => e.kind === 'hotel-angry')).toBe(true);
    expect(result.state.hotel!.rooms['0-0']).toMatchObject({ guestId: null, dirty: false });
  });

  it('buồng phòng dọn xong thì về chỗ chờ ở hành lang dọc, không đứng trước cửa phòng', () => {
    let state = unwrap(hireHotelStaff(readyHotel(), 'housekeeper'));
    state.hotel!.rooms['0-0']!.dirty = true;
    let t = T0;
    for (let i = 0; i < 120; i++) state = advance(state, (t += 500), () => 0.5).state;
    const layout = hotelLayout(state.size);
    const member = state.hotel!.staff.find((s) => s.role === 'housekeeper')!;
    expect(state.hotel!.rooms['0-0']!.dirty).toBe(false);
    expect(member.pos).toEqual(staffRestSpots(layout)[0]);
    // Chỗ chờ không phải ô ngay trước cửa phòng nào.
    for (const room of layout.rooms) expect(member.pos).not.toEqual({ x: room.door.x, y: room.door.y + 1 });
  });

  it('người chơi tự dọn phòng bẩn được', () => {
    const state = readyHotel();
    state.hotel!.rooms['0-0']!.dirty = true;
    const cleaned = unwrap(cleanRoom(state, '0-0'));
    expect(cleaned.hotel!.rooms['0-0']!.dirty).toBe(false);
    expect(cleanRoom(cleaned, '0-0').ok).toBe(false);
  });

  it('mở rộng sàn: giữ phòng đã mở, khách đang ở vẫn ở trong phòng', () => {
    let state = withCouple(readyHotel());
    let t = T0;
    for (let i = 0; i < 400 && !state.hotel!.guests.some((g) => g.phase.kind === 'staying'); i++) {
      state = advance(state, (t += 500), () => 0.5).state;
    }
    state = unwrap(expandRestaurant({ ...state, coins: 1_000_000 }, 'height'));
    const guest = state.hotel!.guests.find((g) => g.phase.kind === 'staying')!;
    const bed = roomById(hotelLayout(state.size), '0-0')!.bed;
    expect(guest.pos).toEqual(bed);
    expect(state.hotel!.rooms['0-0']?.guestId).toBe(guest.id);
  });
});

describe('lưu / đọc khách sạn', () => {
  it('giữ nguyên khi lưu rồi đọc lại; bản lưu v8 cũ là chưa xây tầng 2', () => {
    let state = readyHotel();
    state = advance(state, T0 + 10_000, () => 0.5).state;
    const loaded = parseGameState(JSON.parse(JSON.stringify(state)), T0 + 10_000)!;
    expect(loaded.hotel).toEqual(state.hotel);

    const v8 = JSON.parse(JSON.stringify(createInitialState(T0))) as Record<string, unknown>;
    delete v8.hotel;
    v8.version = 8;
    expect(parseGameState(v8, T0)?.hotel).toBeNull();
  });

  it('sửa dữ liệu hỏng: phòng không tồn tại, hạng sai, khách mồ côi, hai lễ tân', () => {
    const raw = JSON.parse(JSON.stringify(readyHotel())) as { hotel: Record<string, unknown> };
    raw.hotel.rooms = {
      '0-0': { tier: 'standard', dirty: false, guestId: 'h999' },
      '9-9': { tier: 'vip', dirty: false, guestId: null },
      '0-1': { tier: 'penthouse', dirty: false, guestId: null },
    };
    raw.hotel.guests = [{ id: 'h500', roomId: '0-2', pos: { x: 0, y: 6 }, path: [], phase: { kind: 'staying', remainingMs: 1 } }];
    raw.hotel.staff = [
      { id: 's900', role: 'receptionist', name: 'A', pos: { x: 0, y: 5 }, path: [] },
      { id: 's901', role: 'receptionist', name: 'B', pos: { x: 0, y: 5 }, path: [] },
      { id: 's902', role: 'boss', name: 'C', pos: { x: 0, y: 5 }, path: [] },
    ];
    const hotel = parseGameState(raw, T0)!.hotel!;
    expect(Object.keys(hotel.rooms)).toEqual(['0-0']);
    expect(hotel.rooms['0-0']?.guestId).toBeNull();
    expect(hotel.guests).toHaveLength(0);
    expect(hotel.staff.map((s) => s.id)).toEqual(['s900']);
  });
});
