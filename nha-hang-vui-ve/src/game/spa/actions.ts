import type { ActionResult } from '../actions';
import { FEMALE_STAFF_NAMES, MALE_STAFF_NAMES } from '../data';
import { hotelLayout } from '../hotel/layout';
import { levelFromXp } from '../levels';
import { maxStaff, staffCount } from '../selectors';
import type { GameState, Spa, TherapistGender } from '../state';
import { nextSpaTier, SPA_BUILD_COST, SPA_TIERS, SPA_UNLOCK_LEVEL, THERAPIST_BASE_PRICE, THERAPISTS } from './config';
import { guestSpot, spaPath, suiteById, tubSpot } from './layout';

const fail = (error: string): ActionResult => ({ ok: false, error });
const succeed = (state: GameState): ActionResult => ({ ok: true, state });

export function createSpa(): Spa {
  return { cabins: {}, guests: [], staff: [], visitsTotal: 0, specialService: false };
}

/** Xây tầng 3 (spa). Phòng trị liệu chưa mở; mở từng phòng bằng `openCabin`. */
export function buildSpa(prev: GameState): ActionResult {
  if (prev.spa) return fail('Đã có tầng 3 rồi.');
  if (!prev.hotel) return fail('Xây tầng 2 khách sạn trước rồi mới xây tầng 3.');
  if (levelFromXp(prev.xp) < SPA_UNLOCK_LEVEL) return fail(`Cần cấp ${SPA_UNLOCK_LEVEL} để xây tầng 3.`);
  if (prev.coins < SPA_BUILD_COST) return fail(`Cần ${SPA_BUILD_COST} xu để xây tầng 3.`);
  const state = structuredClone(prev);
  state.coins -= SPA_BUILD_COST;
  state.spa = createSpa();
  return succeed(state);
}

/** Mở một suite (phòng massage + phòng tắm, hạng tiêu chuẩn). */
export function openCabin(prev: GameState, cabinId: string): ActionResult {
  if (!prev.spa) return fail('Chưa xây tầng 3.');
  if (!suiteById(hotelLayout(prev.size), cabinId)) return fail('Không tìm thấy suite.');
  if (prev.spa.cabins[cabinId]) return fail('Phòng này đã mở rồi.');
  const cost = SPA_TIERS.massage.cost;
  if (prev.coins < cost) return fail(`Cần ${cost} xu để mở phòng trị liệu.`);
  const state = structuredClone(prev);
  state.coins -= cost;
  state.spa!.cabins[cabinId] = { tier: 'massage', dirty: false, guestId: null };
  return succeed(state);
}

/** Nâng hạng phòng trị liệu, kể cả khi đang có khách: lượt đang làm tính giá hạng mới. */
export function upgradeCabin(prev: GameState, cabinId: string): ActionResult {
  const cabin = prev.spa?.cabins[cabinId];
  if (!cabin) return fail('Phòng chưa mở.');
  const to = nextSpaTier(cabin.tier);
  if (!to) return fail('Phòng đã là hạng cao nhất.');
  const cost = SPA_TIERS[to].cost;
  if (prev.coins < cost) return fail(`Cần ${cost} xu để nâng lên ${SPA_TIERS[to].name.toLowerCase()}.`);
  const state = structuredClone(prev);
  state.coins -= cost;
  state.spa!.cabins[cabinId] = { ...cabin, tier: to };
  return succeed(state);
}

/** Người chơi tự tay thay khăn cho phòng vừa dùng xong. */
export function changeTowels(prev: GameState, cabinId: string): ActionResult {
  const cabin = prev.spa?.cabins[cabinId];
  if (!cabin?.dirty) return fail('Phòng này không cần thay khăn.');
  const state = structuredClone(prev);
  state.spa!.cabins[cabinId] = { ...cabin, dirty: false };
  state.xp += 1;
  return succeed(state);
}

/** Bật/tắt dịch vụ đặc biệt (áp dụng cho các lượt massage bắt đầu sau đó). */
export function toggleSpecialService(prev: GameState): ActionResult {
  if (!prev.spa) return fail('Chưa xây tầng 3.');
  const state = structuredClone(prev);
  state.spa!.specialService = !state.spa!.specialService;
  return succeed(state);
}

/** Giá thuê tăng dần theo số kỹ thuật viên cùng giới đã có. */
export function therapistPrice(state: GameState, gender: TherapistGender): number {
  const count = state.spa?.staff.filter((s) => s.gender === gender).length ?? 0;
  return Math.round(THERAPIST_BASE_PRICE * (1 + 0.5 * Math.max(0, count - 1)));
}

/** Thuê kỹ thuật viên spa: nữ (massage cho khách nam) hoặc nam (massage cho khách nữ). */
export function hireTherapist(prev: GameState, gender: TherapistGender): ActionResult {
  if (!prev.spa) return fail('Xây tầng 3 trước rồi mới thuê kỹ thuật viên.');
  const limit = maxStaff(prev);
  if (staffCount(prev) >= limit) return fail(`Cấp hiện tại chỉ thuê tối đa ${limit} nhân viên.`);
  const price = therapistPrice(prev, gender);
  if (prev.coins < price) return fail(`Không đủ xu để thuê ${THERAPISTS[gender].title.toLowerCase()}.`);
  const state = structuredClone(prev);
  const uid = state.nextUid++;
  const layout = hotelLayout(state.size);
  const names = gender === 'female' ? FEMALE_STAFF_NAMES : MALE_STAFF_NAMES;
  state.spa!.staff.push({
    id: `s${uid}`,
    role: 'therapist',
    gender,
    name: names[(uid + 3) % names.length] ?? 'Bạn mới',
    pos: { ...layout.landing },
    path: [],
    task: null,
  });
  state.coins -= price;
  return succeed(state);
}

export function fireTherapist(prev: GameState, staffId: string): ActionResult {
  if (!prev.spa?.staff.some((s) => s.id === staffId)) return fail('Không tìm thấy nhân viên.');
  const state = structuredClone(prev);
  state.spa!.staff = state.spa!.staff.filter((s) => s.id !== staffId);
  return succeed(state);
}

/**
 * Sàn vừa mở rộng: bố cục đổi. Khách đang nằm/massage được đặt thẳng vào giường (đang tắm
 * thì vào bồn), khách đang
 * đi thì làm lại từ đầu cầu thang; kỹ thuật viên về sảnh nhận việc lại.
 */
export function relayoutSpa(state: GameState): void {
  const spa = state.spa;
  if (!spa) return;
  const layout = hotelLayout(state.size);
  for (const guest of spa.guests) {
    const slot = suiteById(layout, guest.cabinId);
    if (slot && (guest.phase.kind === 'waiting' || guest.phase.kind === 'massage')) {
      guest.pos = guestSpot(slot);
      guest.path = [];
      continue;
    }
    if (slot && (guest.phase.kind === 'to-tub' || guest.phase.kind === 'bathing')) {
      guest.pos = tubSpot(slot);
      guest.path = [];
      continue;
    }
    guest.pos = { ...layout.landing };
    guest.path = guest.phase.kind === 'to-cabin' && slot ? (spaPath(layout, layout.landing, guestSpot(slot), slot) ?? []) : [];
  }
  for (const member of spa.staff) {
    member.pos = { ...layout.landing };
    member.path = [];
    member.task = null;
  }
}
