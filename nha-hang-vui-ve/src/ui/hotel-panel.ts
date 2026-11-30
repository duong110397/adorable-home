import { hotelStaffPrice } from '../game/hotel/actions';
import {
  CHECKIN_PATIENCE_MS,
  HOTEL_BUILD_COST,
  HOTEL_STAFF_DEFS,
  HOTEL_STAFF_ROLES,
  HOTEL_UNLOCK_LEVEL,
  nextTier,
  ROOM_TIERS,
  TIER_ORDER,
} from '../game/hotel/config';
import { hotelLayout, roomById } from '../game/hotel/layout';
import { levelFromXp } from '../game/levels';
import { maxStaff, staffCount } from '../game/selectors';
import type { GameState, Hotel, HotelStaff } from '../game/state';
import { esc, formatDuration, formatNumber } from './format';

/** Giao diện HTML cho tầng 2 khách sạn: thanh thông tin phòng, bảng điều khiển, thuê nhân viên. */

/** Số phòng dễ đọc: dải 0 → 201, 202…; dải 1 → 221, 222… */
export function roomLabel(roomId: string): string {
  const [band, index] = roomId.split('-').map(Number);
  return `Phòng ${200 + (band ?? 0) * 20 + (index ?? 0) + 1}`;
}

function roomStatus(hotel: Hotel, roomId: string): string {
  const room = hotel.rooms[roomId];
  if (!room) return '🔒 Chưa mở';
  if (room.dirty) return '🧺 Cần dọn';
  if (!room.guestId) return '✅ Trống';
  const guest = hotel.guests.find((g) => g.id === room.guestId);
  if (guest?.phase.kind === 'staying') return '💕 Cặp đôi đang bận · 🚫 Đừng làm phiền';
  return '💑 Cặp đôi đang lên';
}

/** Thanh chế độ khi xem tầng 2 (chưa xây / đang chọn phòng / gợi ý). */
export function renderHotelBar(state: GameState, inspectRoomId: string | null): string {
  const { hotel } = state;
  if (!hotel) {
    const level = levelFromXp(state.xp);
    if (level < HOTEL_UNLOCK_LEVEL) return `<span>🏗️ Tầng 2 khách sạn mở khoá ở cấp ${HOTEL_UNLOCK_LEVEL}.</span>`;
    return `<span>🏗️ Xây tầng 2 làm khách sạn: cặp đôi ăn no ở nhà hàng sẽ rủ nhau lên thuê phòng.</span>
      <button class="btn" data-action="build-hotel" ${state.coins < HOTEL_BUILD_COST ? 'disabled' : ''}>Xây · 💰 ${esc(formatNumber(HOTEL_BUILD_COST))}</button>`;
  }
  const slot = inspectRoomId ? roomById(hotelLayout(state.size), inspectRoomId) : undefined;
  if (!slot) {
    if (!hotel.staff.some((s) => s.role === 'receptionist')) {
      return `<span>💁 Chưa có lễ tân nên chưa nhận khách: thuê lễ tân ở tab Nhân viên.</span>
        <button class="btn" data-action="tab" data-tab="staff">👥 Nhân viên</button>`;
    }
    if (Object.keys(hotel.rooms).length === 0) return '<span>🔒 Bấm vào một phòng trên tầng 2 để mở phòng đầu tiên.</span>';
    return '';
  }
  const room = hotel.rooms[slot.id];
  const close = '<button class="btn btn--ghost" data-action="close-room" aria-label="Bỏ chọn">✕</button>';
  if (!room) {
    const cost = ROOM_TIERS.standard.cost;
    return `<span><b>🔒 ${esc(roomLabel(slot.id))}</b> chưa mở · ${esc(ROOM_TIERS.standard.name)} ${ROOM_TIERS.standard.rate} xu/lượt</span>
      <button class="btn" data-action="open-room" data-room="${esc(slot.id)}" ${state.coins < cost ? 'disabled' : ''}>Mở phòng · 💰 ${esc(formatNumber(cost))}</button>
      ${close}`;
  }
  const def = ROOM_TIERS[room.tier];
  const to = nextTier(room.tier);
  const upgrade = to
    ? `<button class="btn" data-action="upgrade-room" data-room="${esc(slot.id)}" ${state.coins < ROOM_TIERS[to].cost ? 'disabled' : ''} title="${room.guestId ? 'Nâng ngay khi khách đang ở: trả phòng tính giá hạng mới' : ''}">⬆️ ${esc(ROOM_TIERS[to].name)} · 💰 ${esc(formatNumber(ROOM_TIERS[to].cost))}</button>`
    : '<span class="lock">👑 Hạng cao nhất</span>';
  const clean = room.dirty ? `<button class="btn btn--ghost" data-action="clean-room" data-room="${esc(slot.id)}">🧺 Tự dọn</button>` : '';
  return `<span><b>${def.emoji} ${esc(roomLabel(slot.id))}</b> · ${esc(def.name)} · ${def.rate} xu/lượt · ${esc(roomStatus(hotel, slot.id))}</span>
    ${clean}${upgrade}${close}`;
}

/** Tab Order khi xem tầng 2: tình hình khách sạn. */
export function renderHotelOverview(state: GameState): string {
  const { hotel } = state;
  if (!hotel) {
    return `<h2>Khách sạn tầng 2</h2>
      <p class="muted">Chưa xây. Xây ở thanh phía trên (cần cấp ${HOTEL_UNLOCK_LEVEL}, ${esc(formatNumber(HOTEL_BUILD_COST))} xu).</p>`;
  }
  const layout = hotelLayout(state.size);
  const rows = layout.rooms
    .filter((slot) => hotel.rooms[slot.id])
    .map((slot) => {
      const room = hotel.rooms[slot.id]!;
      return `<li class="card${room.dirty ? ' card--urgent' : ''}">
        <span class="card__emoji">${ROOM_TIERS[room.tier].emoji}</span>
        <span class="card__body">
          <span class="card__title">${esc(roomLabel(slot.id))} · ${esc(ROOM_TIERS[room.tier].name)}</span>
          <span class="card__meta">${esc(roomStatus(hotel, slot.id))}</span>
        </span>
        <button class="btn btn--ghost" data-action="inspect-room" data-room="${esc(slot.id)}">Xem</button>
      </li>`;
    })
    .join('');
  const waiting = hotel.guests.filter((g) => g.phase.kind === 'checkin');
  const urgent = waiting.some((g) => g.phase.kind === 'checkin' && g.phase.patienceMs < CHECKIN_PATIENCE_MS / 3);
  const dirty = Object.values(hotel.rooms).filter((r) => r.dirty).length;
  const hasHousekeeper = hotel.staff.some((s) => s.role === 'housekeeper');
  const hint =
    dirty >= 2 && !hasHousekeeper
      ? `<p class="hint">🧺 ${dirty} phòng đang bẩn, chưa cho thuê được: thuê buồng phòng, hoặc bấm vào phòng để tự dọn.</p>`
      : urgent
        ? '<p class="hint">🛎️ Khách đang chờ ở quầy lâu: kiểm tra lễ tân nhé.</p>'
        : '';
  return `
    <h2>Khách sạn tầng 2 <small class="muted">(${Object.keys(hotel.rooms).length}/${layout.rooms.length} phòng)</small></h2>
    ${hint}
    ${rows ? `<ul class="card-list">${rows}</ul>` : '<p class="muted">Chưa mở phòng nào. Bấm vào một phòng 🔒 trên tầng 2 để mở.</p>'}
    <h2>Tình hình</h2>
    <ul class="facts">
      <li>🛎️ Chờ ở quầy: <b>${waiting.length}</b> · 💕 Đang bận: <b>${hotel.guests.filter((g) => g.phase.kind === 'staying').length}</b></li>
      <li>🧺 Phòng cần dọn: <b>${dirty}</b></li>
      <li>💑 Đã đón: <b>${esc(formatNumber(hotel.checkoutsTotal))}</b> cặp đôi</li>
    </ul>
    <details class="howto">
      <summary>Cách chơi khách sạn</summary>
      <ol>
        <li>Khách đi theo cặp 💑: ăn no ở nhà hàng xong là rủ nhau lên cầu thang ngoài hông nhà, tới quầy 💁 làm thủ tục rồi vào phòng trống.</li>
        <li>Không có lễ tân thì không có khách; khách chờ quầy quá lâu sẽ bỏ về 😠.</li>
        <li>Vào phòng là chui vào chăn 💕 (treo biển đừng làm phiền); xong việc thì trả phòng và trả tiền 💰. Phòng thành bẩn 🧺, cần dọn trước khi cho thuê tiếp.</li>
        <li>Buồng phòng tự đi dọn; bạn cũng có thể bấm vào phòng bẩn để tự dọn.</li>
        <li>Bấm vào phòng để mở phòng mới hoặc nâng hạng (nâng được cả khi khách đang ở, trả phòng tính giá hạng mới): phòng đôi, VIP trả nhiều tiền hơn.</li>
        <li>Hết phòng trống hoặc không có lễ tân thì cặp đôi ăn xong đi về luôn: mở thêm phòng để kiếm thêm.</li>
      </ol>
    </details>`;
}

function describeHotelStaff(member: HotelStaff, hotel: Hotel): string {
  if (member.role === 'receptionist') {
    const queue = hotel.guests.filter((g) => g.phase.kind === 'checkin').length;
    return member.path.length ? 'Đang tới quầy' : queue ? `Đang làm thủ tục (${queue} khách chờ)` : 'Đứng quầy, chờ khách';
  }
  if (!member.task) return 'Đang rảnh';
  return `${member.task.kind === 'cleaning' ? 'Đang dọn' : 'Đang tới'} ${roomLabel(member.task.roomId).toLowerCase()}`;
}

/** Phần nhân viên khách sạn trong tab Nhân viên. */
export function renderHotelStaff(state: GameState): string {
  const { hotel } = state;
  if (!hotel) return '';
  const full = staffCount(state) >= maxStaff(state);
  const hire = HOTEL_STAFF_ROLES.map((role) => {
    const def = HOTEL_STAFF_DEFS[role];
    const price = hotelStaffPrice(state, role);
    const atMax = def.max !== null && hotel.staff.filter((s) => s.role === role).length >= def.max;
    return `<li class="card">
      <span class="card__emoji">${def.emoji}</span>
      <span class="card__body"><span class="card__title">${esc(def.title)}</span><span class="card__meta">${esc(def.duty)}</span></span>
      ${
        atMax
          ? '<span class="lock">Đã đủ</span>'
          : `<button class="btn" data-action="hire-hotel" data-role="${role}" ${full || state.coins < price ? 'disabled' : ''}>Thuê · 💰 ${esc(formatNumber(price))}</button>`
      }
    </li>`;
  }).join('');
  const roster = hotel.staff
    .map(
      (member) => `<li class="card">
        <span class="card__emoji">${HOTEL_STAFF_DEFS[member.role].emoji}</span>
        <span class="card__body"><span class="card__title">${esc(member.name)} · ${esc(HOTEL_STAFF_DEFS[member.role].title)}</span><span class="card__meta">${esc(describeHotelStaff(member, hotel))}</span></span>
        <button class="btn btn--ghost" data-action="fire-hotel" data-staff="${esc(member.id)}">Cho nghỉ</button>
      </li>`,
    )
    .join('');
  return `
    <h2>Nhân viên khách sạn</h2>
    <ul class="card-list">${hire}</ul>
    ${roster ? `<ul class="card-list">${roster}</ul>` : ''}`;
}

/** Tab Mua sắm khi xem tầng 2: bảng giá phòng. */
export function renderHotelShop(state: GameState): string {
  if (!state.hotel) return renderHotelOverview(state);
  const tiers = TIER_ORDER.map((tier) => {
    const def = ROOM_TIERS[tier];
    return `<li class="card">
      <span class="card__emoji">${def.emoji}</span>
      <span class="card__body">
        <span class="card__title">${esc(def.name)}</span>
        <span class="card__meta">${def.rate} xu/lượt · bận ${esc(formatDuration(def.stayMs))} · +${def.xp} XP</span>
      </span>
      <span class="lock">💰 ${esc(formatNumber(def.cost))}</span>
    </li>`;
  }).join('');
  return `<h2>Phòng khách sạn</h2>
    <p class="muted">Bấm vào một phòng trên tầng 2 để mở phòng (hạng thường) hoặc nâng hạng.</p>
    <ul class="card-list">${tiers}</ul>`;
}
