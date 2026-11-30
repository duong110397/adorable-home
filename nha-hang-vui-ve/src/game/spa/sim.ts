import { tileKey, type Point } from '../grid';
import { hotelLayout, staffRestSpots, type HotelLayout } from '../hotel/layout';
import { effectiveBeauty } from '../selectors';
import type { GameState, Spa, SpaGuest, Therapist, TherapistGender } from '../state';
import { moveAlong, type GameEvent } from '../sim/common';
import {
  CLIMB_MS,
  SPA_GUEST_SPEED,
  SPA_PATIENCE_MS,
  SPA_TIER_ORDER,
  SPA_TIERS,
  SPECIAL_ACCEPT_PERCENT,
  SPECIAL_BONUS,
  SPECIAL_EXTRA_MS,
  THERAPIST_GENDERS,
  THERAPIST_SPEED,
  TOWEL_MS,
} from './config';
import { guestSpot, spaPath, spaSuites, suiteAt, suiteById, therapistSpot, tubSpot } from './layout';

/**
 * Spa tầng 3. Mỗi lượt là một cặp đôi (một nam một nữ) dùng một suite (hai phòng gộp lại,
 * xem layout.ts), đi qua hai bước:
 *   1. Phòng massage: mỗi người một giường (có vách ngăn), mỗi người một kỹ thuật viên:
 *      nữ làm cho khách nam, nam làm cho khách nữ.
 *   2. Phòng tắm: qua cửa thông sang bồn sục tắm riêng (không cần kỹ thuật viên), xong thì
 *      trả tiền và về.
 * Suite sau mỗi lượt cần thay khăn, xả bồn (kỹ thuật viên rảnh tay làm, hoặc người chơi tự làm).
 */

/** Một bước mô phỏng spa (nếu đã xây). Thay đổi trực tiếp `state`. */
export function stepSpa(state: GameState, dtMs: number, events: GameEvent[]): void {
  const spa = state.spa;
  if (!spa) return;
  const layout = hotelLayout(state.size);
  updateGuests(state, spa, layout, dtMs, events);
  for (const member of spa.staff) updateTherapist(state, spa, member, layout, dtMs);
}

/** Phòng trị liệu sẵn sàng: đã mở, sạch, chưa có khách. Hạng cao trước (khách thích sang). */
export function freeCabinIds(spa: Spa, layout: HotelLayout): string[] {
  const rank = (id: string) => SPA_TIER_ORDER.indexOf(spa.cabins[id]!.tier);
  return spaSuites(layout)
    .map((suite) => suite.id)
    .filter((id) => {
      const cabin = spa.cabins[id];
      return cabin !== undefined && !cabin.dirty && cabin.guestId === null;
    })
    .sort((a, b) => rank(b) - rank(a));
}

/** Đủ người để massage: có ít nhất một kỹ thuật viên nữ và một kỹ thuật viên nam. */
export function hasMassageTeam(spa: Spa): boolean {
  return THERAPIST_GENDERS.every((gender) => spa.staff.some((s) => s.gender === gender));
}

// ---------------------------------------------------------------- Khách

/**
 * Cặp đôi vừa trả phòng khách sạn (vui vẻ) rủ nhau lên spa: giữ ngay phòng trị liệu trống
 * tốt nhất, leo cầu thang mất `climbMs` rồi mới xuất hiện ở tầng 3. Cần đủ kỹ thuật viên
 * nam và nữ. Trả về `true` nếu cặp đôi lên spa.
 */
export function sendCoupleToSpa(state: GameState, climbMs: number): boolean {
  const spa = state.spa;
  if (!spa || !hasMassageTeam(spa)) return false;
  const layout = hotelLayout(state.size);
  const cabinId = freeCabinIds(spa, layout)[0];
  const cabin = cabinId ? spa.cabins[cabinId] : undefined;
  if (!cabinId || !cabin) return false;
  const guest: SpaGuest = {
    id: `p${state.nextUid++}`,
    cabinId,
    pos: { ...layout.landing },
    path: [],
    phase: { kind: 'climbing', remainingMs: Math.max(0, climbMs) + CLIMB_MS },
  };
  spa.guests.push(guest);
  cabin.guestId = guest.id;
  return true;
}

function leave(spa: Spa, guest: SpaGuest, layout: HotelLayout, mood: 'happy' | 'angry'): void {
  guest.phase = { kind: 'leaving', mood };
  guest.path = spaPath(layout, guest.pos, layout.landing, suiteById(layout, guest.cabinId) ?? null) ?? [];
  const cabin = spa.cabins[guest.cabinId];
  if (!cabin || cabin.guestId !== guest.id) return;
  cabin.guestId = null;
  // Dùng xong cả hai bước thì phòng cần dọn; bỏ về lúc còn chờ thì phòng vẫn sạch.
  if (mood === 'happy') cabin.dirty = true;
}

/** Cặp đôi có đồng ý dùng dịch vụ đặc biệt không: cố định theo mã khách (không cần ngẫu nhiên). */
export function acceptsSpecial(guestId: string): boolean {
  let h = 0;
  for (let i = 0; i < guestId.length; i++) h = (h * 31 + guestId.charCodeAt(i)) | 0;
  return Math.abs(h) % 100 < SPECIAL_ACCEPT_PERCENT;
}

/** Kỹ thuật viên giới tính `gender` đã đứng sẵn ở phòng này, chờ khách nằm xuống. */
function readyTherapist(spa: Spa, cabinId: string, gender: TherapistGender): Therapist | undefined {
  return spa.staff.find((s) => s.gender === gender && s.task?.kind === 'to-massage' && s.task.cabinId === cabinId && s.path.length === 0);
}

function updateGuests(state: GameState, spa: Spa, layout: HotelLayout, dtMs: number, events: GameEvent[]): void {
  for (const guest of [...spa.guests]) {
    const { phase } = guest;
    const cabin = spa.cabins[guest.cabinId];
    switch (phase.kind) {
      case 'climbing': {
        phase.remainingMs -= dtMs;
        if (phase.remainingMs > 0) break;
        const suite = suiteById(layout, guest.cabinId);
        const path = suite && spaPath(layout, layout.landing, guestSpot(suite), suite);
        guest.pos = { ...layout.landing };
        if (!path) {
          leave(spa, guest, layout, 'angry');
          break;
        }
        guest.path = path;
        guest.phase = { kind: 'to-cabin' };
        break;
      }
      case 'to-cabin':
        if (moveAlong(guest, SPA_GUEST_SPEED, dtMs)) guest.phase = { kind: 'waiting', patienceMs: SPA_PATIENCE_MS };
        break;
      case 'waiting': {
        // Bắt đầu khi đủ cả hai kỹ thuật viên (nữ cho khách nam, nam cho khách nữ).
        const team = THERAPIST_GENDERS.map((gender) => readyTherapist(spa, guest.cabinId, gender));
        if (cabin && team.every((member) => member !== undefined)) {
          for (const member of team) member!.task = { kind: 'massaging', cabinId: guest.cabinId };
          // Dịch vụ đặc biệt (nếu đang bật và khách đồng ý): lâu hơn, trả thêm tiền lúc về.
          if (spa.specialService && acceptsSpecial(guest.id)) guest.special = true;
          guest.phase = { kind: 'massage', remainingMs: SPA_TIERS[cabin.tier].massageMs + (guest.special ? SPECIAL_EXTRA_MS : 0) };
          break;
        }
        phase.patienceMs -= dtMs;
        if (phase.patienceMs <= 0) {
          leave(spa, guest, layout, 'angry');
          events.push({ kind: 'spa-angry', guestId: guest.id });
        }
        break;
      }
      case 'massage': {
        phase.remainingMs -= dtMs;
        if (phase.remainingMs > 0) break;
        // Xong bước 1: qua cửa thông sang phòng tắm sục.
        const suite = suiteById(layout, guest.cabinId);
        guest.path = (suite && spaPath(layout, guest.pos, tubSpot(suite), suite)) ?? [];
        guest.phase = { kind: 'to-tub' };
        break;
      }
      case 'to-tub':
        if (moveAlong(guest, SPA_GUEST_SPEED, dtMs)) {
          guest.phase = { kind: 'bathing', remainingMs: cabin ? SPA_TIERS[cabin.tier].bathMs : 0 };
        }
        break;
      case 'bathing': {
        phase.remainingMs -= dtMs;
        if (phase.remainingMs > 0) break;
        if (cabin) {
          const def = SPA_TIERS[cabin.tier];
          const base = def.rate * (guest.special ? 1 + SPECIAL_BONUS : 1);
          const amount = Math.round(base * (1 + Math.max(0, effectiveBeauty(state)) / 100));
          state.coins += amount;
          state.xp += def.xp;
          spa.visitsTotal += 1;
          events.push({ kind: 'spa-paid', cabinId: guest.cabinId, amount });
        }
        leave(spa, guest, layout, 'happy');
        break;
      }
      case 'leaving':
        if (moveAlong(guest, SPA_GUEST_SPEED, dtMs)) spa.guests = spa.guests.filter((g) => g.id !== guest.id);
        break;
    }
  }
}

// ---------------------------------------------------------------- Kỹ thuật viên

/** Phòng có khách đang tới/nằm chờ mà chưa có kỹ thuật viên giới tính `gender` nhận. */
function cabinsNeedingMassage(spa: Spa, gender: TherapistGender): string[] {
  const claimed = new Set(
    spa.staff.flatMap((s) =>
      s.gender === gender && s.task && (s.task.kind === 'to-massage' || s.task.kind === 'massaging') ? [s.task.cabinId] : [],
    ),
  );
  return spa.guests.filter((g) => (g.phase.kind === 'to-cabin' || g.phase.kind === 'waiting') && !claimed.has(g.cabinId)).map((g) => g.cabinId);
}

/** Phòng cần thay khăn mà chưa có ai nhận. */
function cabinsNeedingTowels(spa: Spa): string[] {
  const claimed = new Set(spa.staff.flatMap((s) => (s.task && (s.task.kind === 'to-towels' || s.task.kind === 'towels') ? [s.task.cabinId] : [])));
  return Object.entries(spa.cabins)
    .filter(([id, cabin]) => cabin.dirty && !claimed.has(id))
    .map(([id]) => id);
}

/** Việc gần nhất trong danh sách phòng (theo độ dài đường đi tới chỗ đứng làm việc). */
function nearestJob(member: Therapist, layout: HotelLayout, cabinIds: readonly string[]): { cabinId: string; path: Point[] } | null {
  let best: { cabinId: string; path: Point[] } | null = null;
  for (const cabinId of cabinIds) {
    const suite = suiteById(layout, cabinId);
    const path = suite && spaPath(layout, member.pos, therapistSpot(suite), suite);
    if (path && (!best || path.length < best.path.length)) best = { cabinId, path };
  }
  return best;
}

function updateTherapist(state: GameState, spa: Spa, member: Therapist, layout: HotelLayout, dtMs: number): void {
  const { task } = member;
  if (!task) {
    // Massage cho khách trước, rảnh mới đi thay khăn.
    const massage = nearestJob(member, layout, cabinsNeedingMassage(spa, member.gender));
    const towels = massage ? null : nearestJob(member, layout, cabinsNeedingTowels(spa));
    if (massage) {
      member.task = { kind: 'to-massage', cabinId: massage.cabinId };
      member.path = massage.path;
    } else if (towels) {
      member.task = { kind: 'to-towels', cabinId: towels.cabinId };
      member.path = towels.path;
    } else if (member.path.length === 0) {
      goRest(spa, member, layout);
    }
    moveAlong(member, THERAPIST_SPEED, dtMs);
    return;
  }

  const cabin = spa.cabins[task.cabinId];
  switch (task.kind) {
    case 'to-massage': {
      // Khách bỏ về trong lúc đang tới thì thôi.
      const guest = spa.guests.find((g) => g.cabinId === task.cabinId && (g.phase.kind === 'to-cabin' || g.phase.kind === 'waiting'));
      if (!guest) {
        member.task = null;
        return;
      }
      // Tới nơi thì đứng chờ đồng nghiệp; đủ người là bắt đầu (xem updateGuests).
      moveAlong(member, THERAPIST_SPEED, dtMs);
      return;
    }
    case 'massaging': {
      // Khách chuyển sang bồn sục thì xong việc, để cặp đôi tắm riêng.
      const busy = spa.guests.some((g) => g.cabinId === task.cabinId && g.phase.kind === 'massage');
      if (busy) return;
      member.task = null;
      goRest(spa, member, layout, task.cabinId);
      return;
    }
    case 'to-towels':
      if (!cabin?.dirty) {
        member.task = null;
        return;
      }
      if (moveAlong(member, THERAPIST_SPEED, dtMs)) member.task = { kind: 'towels', cabinId: task.cabinId, remainingMs: TOWEL_MS };
      return;
    case 'towels':
      if (!cabin?.dirty) {
        member.task = null;
        return;
      }
      task.remainingMs -= dtMs;
      if (task.remainingMs > 0) return;
      cabin.dirty = false;
      state.xp += 1;
      member.task = null;
      goRest(spa, member, layout, task.cabinId);
      return;
  }
}

/** Về chỗ đứng chờ riêng ở hành lang dọc (giống buồng phòng tầng 2), không chắn cửa phòng. */
function goRest(spa: Spa, member: Therapist, layout: HotelLayout, fromCabinId: string | null = null): void {
  const spots = staffRestSpots(layout);
  const spot = spots[spa.staff.indexOf(member) % Math.max(1, spots.length)];
  if (!spot || tileKey(member.pos) === tileKey(spot)) return;
  const from = fromCabinId ? suiteById(layout, fromCabinId) : suiteAt(layout, Math.round(member.pos.x), Math.round(member.pos.y));
  member.path = spaPath(layout, member.pos, spot, from ?? null) ?? [];
}
