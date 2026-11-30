import { describe, expect, it } from 'vitest';
import { expandRestaurant, type ActionResult } from '../actions';
import { advance } from '../engine';
import { buildHotel, hireHotelStaff, openRoom } from '../hotel/actions';
import { hotelLayout, roomAt } from '../hotel/layout';
import { sendCoupleUpstairs } from '../hotel/sim';
import { parseGameState } from '../save';
import { maxStaff, staffCount } from '../selectors';
import { createInitialState, type GameState } from '../state';
import { buildSpa, changeTowels, fireTherapist, hireTherapist, openCabin, toggleSpecialService, upgradeCabin } from './actions';
import { SPA_BUILD_COST, SPA_TIERS, SPECIAL_BONUS, SPECIAL_EXTRA_MS } from './config';
import { guestSpot, spaPath, spaSuites, suiteById, suiteOpening, tubSpot } from './layout';
import { acceptsSpecial, freeCabinIds, sendCoupleToSpa } from './sim';

const T0 = 1_000_000;

function unwrap(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

/** Có tầng 2 (lễ tân + 1 phòng) và tầng 3 (1 phòng trị liệu, 1 KTV nữ + 1 KTV nam); nhà hàng không có bàn. */
function readySpa({ female = true, male = true } = {}): GameState {
  let state = unwrap(buildHotel({ ...createInitialState(T0), coins: 1_000_000, xp: 1_000_000 }));
  state = unwrap(openRoom(state, '0-0'));
  state = unwrap(hireHotelStaff(state, 'receptionist'));
  state = unwrap(buildSpa(state));
  state = unwrap(openCabin(state, '0-0'));
  if (female) state = unwrap(hireTherapist(state, 'female'));
  if (male) state = unwrap(hireTherapist(state, 'male'));
  return { ...state, items: state.items.filter((i) => !i.defId.startsWith('table')) };
}

/** Chạy mô phỏng tới khi `done` đúng (tối đa ~10 phút trò chơi). */
function runUntil(state: GameState, done: (s: GameState) => boolean, from = T0): { state: GameState; t: number } {
  let t = from;
  for (let i = 0; i < 1_200 && !done(state); i++) state = advance(state, (t += 500), () => 0.5).state;
  return { state, t };
}

describe('bố cục suite tầng 3', () => {
  it('gộp từng cặp phòng trong dải: phòng massage + phòng tắm; dải lẻ thì phòng cuối bỏ trống', () => {
    const layout = hotelLayout({ width: 10, height: 7 }); // mỗi dải 4 phòng
    expect(spaSuites(layout).map((s) => [s.massage.id, s.bath.id])).toEqual([
      ['0-0', '0-1'],
      ['0-2', '0-3'],
      ['1-0', '1-1'],
      ['1-2', '1-3'],
    ]);
    const odd = hotelLayout({ width: 12, height: 7 }); // 5 phòng mỗi dải
    expect(spaSuites(odd).some((s) => s.massage.id === '0-4' || s.bath.id === '0-4')).toBe(false);
  });

  it('vào suite chỉ qua cửa phòng massage; massage ↔ tắm chỉ qua cửa thông', () => {
    const layout = hotelLayout({ width: 10, height: 7 });
    for (const suite of spaSuites(layout)) {
      const toTub = spaPath(layout, layout.landing, tubSpot(suite), suite)!;
      expect(toTub, suite.id).not.toBeNull();
      // Bước đầu tiên vào suite là ô cửa phòng massage; bước sang phòng tắm là qua cửa thông.
      const firstInside = toTub.find((p) => roomAt(layout, p.x, p.y));
      expect(firstInside).toEqual(suite.massage.door);
      const firstBath = toTub.findIndex((p) => roomAt(layout, p.x, p.y) === suite.bath);
      expect([toTub[firstBath - 1], toTub[firstBath]]).toEqual([...suiteOpening(suite)]);
      // Từ phòng tắm ra hành lang cũng phải vòng qua phòng massage.
      const out = spaPath(layout, tubSpot(suite), layout.landing, suite)!;
      expect(out).toContainEqual(suite.massage.door);
      expect(out).toContainEqual(suiteOpening(suite)[0]);
    }
  });
});

describe('xây và quản lý tầng 3 spa', () => {
  it('cần tầng 2, đủ cấp và xu; mở và nâng hạng phòng trị liệu', () => {
    const rich = { ...createInitialState(T0), coins: 1_000_000, xp: 1_000_000 };
    expect(buildSpa(rich).ok).toBe(false);
    const withHotel = unwrap(buildHotel(rich));
    expect(buildSpa({ ...withHotel, coins: SPA_BUILD_COST - 1 }).ok).toBe(false);
    expect(buildSpa({ ...withHotel, xp: 0 }).ok).toBe(false);

    let state = unwrap(buildSpa(withHotel));
    expect(state.coins).toBe(withHotel.coins - SPA_BUILD_COST);
    expect(openCabin(state, '9-9').ok).toBe(false);
    // '0-1' là phòng tắm của suite '0-0', không mở riêng được.
    expect(openCabin(state, '0-1').ok).toBe(false);
    state = unwrap(openCabin(state, '0-2'));
    expect(openCabin(state, '0-2').ok).toBe(false);
    state = unwrap(upgradeCabin(state, '0-2'));
    state = unwrap(upgradeCabin(state, '0-2'));
    expect(state.spa!.cabins['0-2']?.tier).toBe('jacuzzi');
    expect(upgradeCabin(state, '0-2').ok).toBe(false);
  });

  it('thuê kỹ thuật viên nam hoặc nữ, tính vào giới hạn nhân viên chung', () => {
    let state = readySpa();
    expect(state.spa!.staff.map((s) => s.gender)).toEqual(['female', 'male']);
    const before = staffCount(state);
    state = unwrap(hireTherapist(state, 'male'));
    expect(staffCount(state)).toBe(before + 1);
    const full = { ...state, xp: 0 };
    if (staffCount(full) >= maxStaff(full)) expect(hireTherapist(full, 'female').ok).toBe(false);
    state = unwrap(fireTherapist(state, state.spa!.staff[0]!.id));
    expect(state.spa!.staff.map((s) => s.gender)).toEqual(['male', 'male']);
  });

  it('khách chọn phòng trị liệu hạng cao nhất còn trống', () => {
    let state = readySpa();
    state = unwrap(openCabin(state, '0-2'));
    state = unwrap(upgradeCabin(state, '0-2'));
    expect(freeCabinIds(state.spa!, hotelLayout(state.size))).toEqual(['0-2', '0-0']);
  });
});

describe('cặp đôi đi spa', () => {
  it('trả phòng khách sạn xong thì lên spa: massage đủ 2 KTV (nữ + nam), sang bồn sục tự tắm, trả tiền, phòng được dọn', () => {
    let state = readySpa();
    state = structuredClone(state);
    expect(sendCoupleUpstairs(state, () => 0.5)).toBe(true);

    // Hết lượt ở khách sạn: cặp đôi ra về và giữ chỗ ở spa.
    let run = runUntil(state, (s) => s.spa!.guests.length > 0);
    state = run.state;
    expect(state.hotel!.guests[0]?.phase).toMatchObject({ kind: 'leaving', mood: 'happy', spa: true });
    const guest = state.spa!.guests[0]!;
    expect(guest.phase.kind).toBe('climbing');
    expect(state.spa!.cabins['0-0']?.guestId).toBe(guest.id);

    // Bước 1: massage tinh dầu, cả hai kỹ thuật viên cùng làm.
    run = runUntil(state, (s) => s.spa!.guests.some((g) => g.phase.kind === 'massage'), run.t);
    state = run.state;
    const slot = suiteById(hotelLayout(state.size), '0-0')!;
    expect(state.spa!.guests[0]!.pos).toEqual(guestSpot(slot));
    expect(state.spa!.staff.map((s) => s.task)).toEqual([
      { kind: 'massaging', cabinId: '0-0' },
      { kind: 'massaging', cabinId: '0-0' },
    ]);

    // Bước 2: tắm sục, không cần kỹ thuật viên.
    run = runUntil(state, (s) => s.spa!.guests.some((g) => g.phase.kind === 'bathing'), run.t);
    state = run.state;
    expect(state.spa!.guests[0]!.pos).toEqual(tubSpot(slot));
    expect(state.spa!.staff.every((s) => s.task?.kind !== 'massaging')).toBe(true);

    const coins = state.coins;
    run = runUntil(state, (s) => s.spa!.visitsTotal > 0, run.t);
    state = run.state;
    expect(state.coins - coins).toBeGreaterThanOrEqual(SPA_TIERS.massage.rate);
    expect(state.spa!.cabins['0-0']).toMatchObject({ dirty: true, guestId: null });

    run = runUntil(state, (s) => !s.spa!.cabins['0-0']!.dirty, run.t);
    expect(run.state.spa!.cabins['0-0']?.dirty).toBe(false);
  });

  it('chỉ có KTV một giới thì chưa đón khách; hết phòng trống cũng không', () => {
    expect(sendCoupleToSpa(structuredClone(readySpa({ male: false })), 0)).toBe(false);
    expect(sendCoupleToSpa(structuredClone(readySpa({ female: false })), 0)).toBe(false);
    const full = structuredClone(readySpa());
    expect(sendCoupleToSpa(full, 0)).toBe(true);
    expect(sendCoupleToSpa(full, 0)).toBe(false);
  });

  it('thiếu một KTV giữa chừng thì không massage được, chờ lâu bỏ về, phòng vẫn sạch', () => {
    let state = structuredClone(readySpa());
    expect(sendCoupleToSpa(state, 0)).toBe(true);
    // KTV nam nghỉ việc ngay sau khi khách lên: KTV nữ tới nhưng không bắt đầu được.
    state = unwrap(fireTherapist(state, state.spa!.staff.find((s) => s.gender === 'male')!.id));
    const run = runUntil(state, (s) => s.spa!.guests.every((g) => g.phase.kind === 'leaving'));
    expect(run.state.spa!.guests[0]?.phase).toEqual({ kind: 'leaving', mood: 'angry' });
    expect(run.state.spa!.cabins['0-0']).toMatchObject({ dirty: false, guestId: null });
    expect(run.state.spa!.visitsTotal).toBe(0);
  });

  it('dịch vụ đặc biệt: mặc định tắt; bật thì khách đồng ý được massage lâu hơn và trả thêm tiền', () => {
    expect(readySpa().spa!.specialService).toBe(false);
    /** Chạy một lượt trọn vẹn, trả về [tiền nhận, thời lượng massage, khách có dùng dịch vụ đặc biệt]. */
    const visit = (special: boolean): [number, number, boolean] => {
      let state = readySpa();
      if (special) state = unwrap(toggleSpecialService(state));
      state = structuredClone(state);
      // Chọn mã khách sao cho khách đồng ý (cố định theo mã).
      while (!acceptsSpecial(`p${state.nextUid}`)) state.nextUid++;
      sendCoupleToSpa(state, 0);
      const started = runUntil(state, (s) => s.spa!.guests.some((g) => g.phase.kind === 'massage'));
      const guest = started.state.spa!.guests[0]!;
      const massageMs = guest.phase.kind === 'massage' ? guest.phase.remainingMs : 0;
      const coins = started.state.coins;
      const done = runUntil(started.state, (s) => s.spa!.visitsTotal > 0, started.t);
      return [done.state.coins - coins, massageMs, guest.special === true];
    };
    const [plain, plainMs, plainSpecial] = visit(false);
    const [extra, extraMs, extraSpecial] = visit(true);
    expect(plainSpecial).toBe(false);
    expect(extraSpecial).toBe(true);
    expect(extraMs - plainMs).toBeGreaterThanOrEqual(SPECIAL_EXTRA_MS - 500);
    expect(extra / plain).toBeCloseTo(1 + SPECIAL_BONUS, 1);
  });

  it('người chơi tự thay khăn được', () => {
    const state = readySpa();
    state.spa!.cabins['0-0']!.dirty = true;
    const done = unwrap(changeTowels(state, '0-0'));
    expect(done.spa!.cabins['0-0']?.dirty).toBe(false);
    expect(changeTowels(done, '0-0').ok).toBe(false);
  });
});

describe('lưu / đọc và mở rộng sàn', () => {
  it('giữ nguyên khi lưu rồi đọc lại; bản lưu chưa có spa là chưa xây', () => {
    let state = structuredClone(readySpa());
    sendCoupleToSpa(state, 0);
    state = advance(state, T0 + 5_000, () => 0.5).state;
    const loaded = parseGameState(JSON.parse(JSON.stringify(state)), T0 + 5_000)!;
    expect(loaded.spa).toEqual(state.spa);

    const old = JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
    delete old.spa;
    expect(parseGameState(old, T0)?.spa).toBeNull();
    // Không có tầng 2 thì cũng không có tầng 3.
    const noHotel = JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
    noHotel.hotel = null;
    expect(parseGameState(noHotel, T0)?.spa).toBeNull();
  });

  it('sửa dữ liệu hỏng: phòng không tồn tại, hạng sai, khách mồ côi, nghề lạ', () => {
    const raw = JSON.parse(JSON.stringify(readySpa())) as { spa: Record<string, unknown> };
    raw.spa.cabins = {
      '0-0': { tier: 'massage', dirty: false, guestId: 'p999' },
      '9-9': { tier: 'jacuzzi', dirty: false, guestId: null },
      '0-1': { tier: 'sauna', dirty: false, guestId: null },
    };
    raw.spa.guests = [{ id: 'p500', cabinId: '0-2', pos: { x: 0, y: 6 }, path: [], phase: { kind: 'massage', remainingMs: 1 } }];
    raw.spa.staff = [
      { id: 's900', role: 'therapist', gender: 'robot', name: 'A', pos: { x: 0, y: 5 }, path: [], task: { kind: 'massaging', cabinId: '0-0' } },
      { id: 's901', role: 'boss', name: 'B', pos: { x: 0, y: 5 }, path: [] },
    ];
    const spa = parseGameState(raw, T0)!.spa!;
    expect(Object.keys(spa.cabins)).toEqual(['0-0']);
    expect(spa.cabins['0-0']?.guestId).toBeNull();
    expect(spa.guests).toHaveLength(0);
    expect(spa.staff.map((s) => s.id)).toEqual(['s900']);
    expect(spa.staff[0]?.task).toBeNull();
    // Giới tính lạ / thiếu (bản lưu cũ) thì mặc định là nữ.
    expect(spa.staff[0]?.gender).toBe('female');
  });

  it('mở rộng sàn: khách đang massage vẫn nằm trên giường, đang tắm vẫn ở trong bồn', () => {
    let state = structuredClone(readySpa());
    sendCoupleToSpa(state, 0);
    state = runUntil(state, (s) => s.spa!.guests.some((g) => g.phase.kind === 'massage')).state;
    state = unwrap(expandRestaurant({ ...state, coins: 1_000_000 }, 'height'));
    const guest = state.spa!.guests[0]!;
    expect(guest.pos).toEqual(guestSpot(suiteById(hotelLayout(state.size), '0-0')!));
    expect(state.spa!.cabins['0-0']?.guestId).toBe(guest.id);

    state = runUntil(state, (s) => s.spa!.guests.some((g) => g.phase.kind === 'bathing')).state;
    state = unwrap(expandRestaurant({ ...state, coins: 1_000_000 }, 'width'));
    expect(state.spa!.guests[0]!.pos).toEqual(tubSpot(suiteById(hotelLayout(state.size), '0-0')!));
  });
});
