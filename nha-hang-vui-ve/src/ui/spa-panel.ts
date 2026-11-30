import { therapistPrice } from '../game/spa/actions';
import {
  nextSpaTier,
  SPA_BUILD_COST,
  SPA_PATIENCE_MS,
  SPA_TIER_ORDER,
  SPA_TIERS,
  SPA_UNLOCK_LEVEL,
  SPECIAL_ACCEPT_PERCENT,
  SPECIAL_BONUS,
  SPECIAL_EXTRA_MS,
  THERAPIST_GENDERS,
  THERAPISTS,
} from '../game/spa/config';
import { hasMassageTeam } from '../game/spa/sim';
import { cabinLabel, spaSuites, suiteById } from '../game/spa/layout';
import { hotelLayout } from '../game/hotel/layout';
import { levelFromXp } from '../game/levels';
import { maxStaff, staffCount } from '../game/selectors';
import type { GameState, Spa, Therapist, TherapistGender } from '../game/state';
import { esc, formatDuration, formatNumber } from './format';

/** Giao diện HTML cho tầng 3 spa: thanh thông tin suite, bảng điều khiển, thuê kỹ thuật viên. */

/** Thiếu kỹ thuật viên giới nào để massage (rỗng = đủ). */
function missingGenders(spa: Spa): TherapistGender[] {
  return THERAPIST_GENDERS.filter((gender) => !spa.staff.some((s) => s.gender === gender));
}

const missingText = (missing: readonly TherapistGender[]): string => missing.map((g) => THERAPISTS[g].title.toLowerCase()).join(' và ');

function cabinStatus(spa: Spa, cabinId: string): string {
  const cabin = spa.cabins[cabinId];
  if (!cabin) return '🔒 Chưa mở';
  if (cabin.dirty) return '🧺 Cần thay khăn, xả bồn';
  if (!cabin.guestId) return '✅ Trống';
  const guest = spa.guests.find((g) => g.id === cabin.guestId);
  switch (guest?.phase.kind) {
    case 'massage':
      return guest.special ? '🔞 Bước 1: massage + dịch vụ đặc biệt · 🚫 Đừng làm phiền' : '💆 Bước 1: đang massage tinh dầu';
    case 'waiting':
      return '⏳ Cặp đôi nằm chờ đủ 2 kỹ thuật viên';
    case 'to-tub':
    case 'bathing':
      return '🛁 Bước 2: cặp đôi tắm sục · 🚫 Đừng làm phiền';
    default:
      return '💑 Cặp đôi đang lên';
  }
}

/** Thanh chế độ khi xem tầng 3 (chưa xây / đang chọn suite / gợi ý). */
export function renderSpaBar(state: GameState, inspectCabinId: string | null): string {
  const { spa } = state;
  if (!spa) {
    if (!state.hotel) return '<span>🏗️ Tầng 3 spa xây được sau khi có tầng 2 khách sạn.</span>';
    if (levelFromXp(state.xp) < SPA_UNLOCK_LEVEL) return `<span>🏗️ Tầng 3 spa mở khoá ở cấp ${SPA_UNLOCK_LEVEL}.</span>`;
    return `<span>🏗️ Xây tầng 3 làm spa: cặp đôi trả phòng xong rủ nhau lên massage tinh dầu rồi tắm sục.</span>
      <button class="btn" data-action="build-spa" ${state.coins < SPA_BUILD_COST ? 'disabled' : ''}>Xây · 💰 ${esc(formatNumber(SPA_BUILD_COST))}</button>`;
  }
  const slot = inspectCabinId ? suiteById(hotelLayout(state.size), inspectCabinId) : undefined;
  if (!slot) {
    if (!hasMassageTeam(spa)) {
      return `<span>💆 Cần cả kỹ thuật viên nữ (làm cho khách nam) và nam (làm cho khách nữ). Còn thiếu ${esc(missingText(missingGenders(spa)))}.</span>
        <button class="btn" data-action="tab" data-tab="staff">👥 Nhân viên</button>`;
    }
    if (Object.keys(spa.cabins).length === 0) return '<span>🔒 Bấm vào một suite trên tầng 3 (phòng massage + phòng tắm) để mở suite đầu tiên.</span>';
    return '';
  }
  const cabin = spa.cabins[slot.id];
  const close = '<button class="btn btn--ghost" data-action="close-room" aria-label="Bỏ chọn">✕</button>';
  if (!cabin) {
    const first = SPA_TIERS.massage;
    return `<span><b>🔒 ${esc(cabinLabel(slot.id))}</b> chưa mở · ${esc(first.name)} ${first.rate} xu/lượt</span>
      <button class="btn" data-action="open-cabin" data-room="${esc(slot.id)}" ${state.coins < first.cost ? 'disabled' : ''}>Mở suite · 💰 ${esc(formatNumber(first.cost))}</button>
      ${close}`;
  }
  const def = SPA_TIERS[cabin.tier];
  const to = nextSpaTier(cabin.tier);
  const upgrade = to
    ? `<button class="btn" data-action="upgrade-cabin" data-room="${esc(slot.id)}" ${state.coins < SPA_TIERS[to].cost ? 'disabled' : ''} title="${cabin.guestId ? 'Nâng ngay khi khách đang dùng: lượt này tính giá hạng mới' : ''}">⬆️ ${esc(SPA_TIERS[to].name)} · 💰 ${esc(formatNumber(SPA_TIERS[to].cost))}</button>`
    : '<span class="lock">🛁 Hạng cao nhất</span>';
  const towels = cabin.dirty ? `<button class="btn btn--ghost" data-action="change-towels" data-room="${esc(slot.id)}">🧺 Tự thay khăn</button>` : '';
  return `<span><b>${def.emoji} ${esc(cabinLabel(slot.id))}</b> · ${esc(def.name)} · ${def.rate} xu/lượt · ${esc(cabinStatus(spa, slot.id))}</span>
    ${towels}${upgrade}${close}`;
}

/** Tab Order khi xem tầng 3: tình hình spa. */
export function renderSpaOverview(state: GameState): string {
  const { spa } = state;
  if (!spa) {
    return `<h2>Spa tầng 3</h2>
      <p class="muted">Chưa xây. Cần tầng 2 khách sạn, cấp ${SPA_UNLOCK_LEVEL} và ${esc(formatNumber(SPA_BUILD_COST))} xu.</p>`;
  }
  const layout = hotelLayout(state.size);
  const suites = spaSuites(layout);
  const rows = suites
    .filter((slot) => spa.cabins[slot.id])
    .map((slot) => {
      const cabin = spa.cabins[slot.id]!;
      return `<li class="card${cabin.dirty ? ' card--urgent' : ''}">
        <span class="card__emoji">${SPA_TIERS[cabin.tier].emoji}</span>
        <span class="card__body">
          <span class="card__title">${esc(cabinLabel(slot.id))} · ${esc(SPA_TIERS[cabin.tier].name)}</span>
          <span class="card__meta">${esc(cabinStatus(spa, slot.id))}</span>
        </span>
        <button class="btn btn--ghost" data-action="inspect-cabin" data-room="${esc(slot.id)}">Xem</button>
      </li>`;
    })
    .join('');
  const waiting = spa.guests.filter((g) => g.phase.kind === 'waiting');
  const urgent = waiting.some((g) => g.phase.kind === 'waiting' && g.phase.patienceMs < SPA_PATIENCE_MS / 3);
  const massaging = spa.guests.filter((g) => g.phase.kind === 'massage').length;
  const bathing = spa.guests.filter((g) => g.phase.kind === 'bathing' || g.phase.kind === 'to-tub').length;
  const missing = missingGenders(spa);
  const dirty = Object.values(spa.cabins).filter((c) => c.dirty).length;
  const hint = missing.length
    ? `<p class="hint">💆 Còn thiếu ${esc(missingText(missing))}: chưa đón được cặp đôi nào.</p>`
    : urgent
    ? '<p class="hint">⏳ Có cặp đôi nằm chờ lâu: thuê thêm kỹ thuật viên (cần đủ một nữ một nam cho mỗi suite) nhé.</p>'
    : dirty >= 2 && spa.staff.length <= 1
      ? `<p class="hint">🧺 ${dirty} suite chờ thay khăn: thuê thêm kỹ thuật viên hoặc bấm vào suite để tự thay.</p>`
      : '';
  return `
    <h2>Spa tầng 3 <small class="muted">(${Object.keys(spa.cabins).length}/${suites.length} suite)</small></h2>
    ${hint}
    ${rows ? `<ul class="card-list">${rows}</ul>` : '<p class="muted">Chưa mở suite nào. Bấm vào một suite 🔒 trên tầng 3 để mở.</p>'}
    <h2>Dịch vụ đặc biệt 🔞</h2>
    <p class="muted">Cho phép kỹ thuật viên "chiều" khách thêm sau khi massage (kéo khăn, 🚫 đừng làm phiền). Khoảng ${SPECIAL_ACCEPT_PERCENT}% cặp đôi đồng ý: massage lâu thêm ${esc(formatDuration(SPECIAL_EXTRA_MS))}, trả thêm ${Math.round(SPECIAL_BONUS * 100)}% tiền.</p>
    <p><button class="btn ${spa.specialService ? '' : 'btn--ghost'}" data-action="toggle-special" aria-pressed="${spa.specialService}">${spa.specialService ? '🔞 Đang bật · Tắt' : 'Bật dịch vụ đặc biệt'}</button></p>
    <h2>Tình hình</h2>
    <ul class="facts">
      <li>⏳ Nằm chờ: <b>${waiting.length}</b> · 💆 Massage: <b>${massaging}</b> · 🛁 Tắm sục: <b>${bathing}</b></li>
      <li>🧺 Phòng cần thay khăn: <b>${dirty}</b></li>
      <li>💑 Đã phục vụ: <b>${esc(formatNumber(spa.visitsTotal))}</b> cặp đôi</li>
    </ul>
    <details class="howto">
      <summary>Cách chơi spa</summary>
      <ol>
        <li>Cặp đôi (một nam một nữ) trả phòng khách sạn xong sẽ rủ nhau lên tầng 3 nếu còn suite trống và có đủ kỹ thuật viên nam lẫn nữ.</li>
        <li>Mỗi suite gồm phòng massage và phòng tắm sục thông nhau.</li>
        <li>Bước 1 · Massage tinh dầu 💆: mỗi người một giường (có vách ngăn), mỗi người một kỹ thuật viên: nữ làm cho khách nam, nam làm cho khách nữ. Phải đủ cả hai mới bắt đầu.</li>
        <li>Bước 2 · Tắm sục 🛁: cặp đôi qua cửa thông sang phòng tắm, tự tắm riêng (không cần kỹ thuật viên, 🚫 đừng làm phiền), xong thì trả tiền 💰 và về.</li>
        <li>Chờ đủ kỹ thuật viên quá lâu thì cặp đôi bỏ về 😠: đông khách thì thuê thêm cả nam lẫn nữ.</li>
        <li>Sau mỗi lượt suite cần thay khăn, xả bồn 🧺; kỹ thuật viên rảnh tay tự làm, hoặc bạn bấm vào suite để làm.</li>
        <li>Nâng hạng suite: đá nóng 🪨, VIP hoa hồng 🌹 trả nhiều tiền hơn. Khách luôn chọn suite hạng cao nhất còn trống.</li>
      </ol>
    </details>`;
}

function describeTherapist(member: Therapist): string {
  const task = member.task;
  if (!task) return 'Đang rảnh';
  const room = cabinLabel(task.cabinId).toLowerCase();
  switch (task.kind) {
    case 'to-massage':
      return member.path.length ? `Đang tới ${room}` : `Chờ đồng nghiệp ở ${room}`;
    case 'massaging':
      return `Đang massage tinh dầu ở ${room}`;
    case 'to-towels':
      return `Đang tới dọn ${room}`;
    case 'towels':
      return `Đang thay khăn, xả bồn ${room}`;
  }
}

/** Phần nhân viên spa trong tab Nhân viên. */
export function renderSpaStaff(state: GameState): string {
  const { spa } = state;
  if (!spa) return '';
  const full = staffCount(state) >= maxStaff(state);
  const hire = THERAPIST_GENDERS.map((gender) => {
    const def = THERAPISTS[gender];
    const price = therapistPrice(state, gender);
    const count = spa.staff.filter((s) => s.gender === gender).length;
    return `<li class="card${count === 0 ? ' card--urgent' : ''}">
      <span class="card__emoji">${def.emoji}</span>
      <span class="card__body"><span class="card__title">${esc(def.title)} <small class="muted">(${count})</small></span><span class="card__meta">${esc(def.duty)}</span></span>
      <button class="btn" data-action="hire-therapist" data-gender="${gender}" ${full || state.coins < price ? 'disabled' : ''}>Thuê · 💰 ${esc(formatNumber(price))}</button>
    </li>`;
  }).join('');
  const roster = spa.staff
    .map(
      (member) => `<li class="card">
        <span class="card__emoji">${THERAPISTS[member.gender].emoji}</span>
        <span class="card__body"><span class="card__title">${esc(member.name)} · ${esc(THERAPISTS[member.gender].title)}</span><span class="card__meta">${esc(describeTherapist(member))}</span></span>
        <button class="btn btn--ghost" data-action="fire-therapist" data-staff="${esc(member.id)}">Cho nghỉ</button>
      </li>`,
    )
    .join('');
  return `
    <h2>Nhân viên spa</h2>
    <p class="muted">Mỗi lượt massage cần một nữ (cho khách nam) và một nam (cho khách nữ).</p>
    <ul class="card-list">${hire}</ul>
    ${roster ? `<ul class="card-list">${roster}</ul>` : ''}`;
}

/** Tab Mua sắm khi xem tầng 3: bảng giá suite. */
export function renderSpaShop(state: GameState): string {
  if (!state.spa) return renderSpaOverview(state);
  const tiers = SPA_TIER_ORDER.map((tier) => {
    const def = SPA_TIERS[tier];
    return `<li class="card">
      <span class="card__emoji">${def.emoji}</span>
      <span class="card__body">
        <span class="card__title">${esc(def.name)}</span>
        <span class="card__meta">${def.rate} xu/lượt · 💆 ${esc(formatDuration(def.massageMs))} + 🛁 ${esc(formatDuration(def.bathMs))} · +${def.xp} XP</span>
      </span>
      <span class="lock">💰 ${esc(formatNumber(def.cost))}</span>
    </li>`;
  }).join('');
  return `<h2>Suite spa</h2>
    <p class="muted">Mỗi suite gộp 2 phòng: phòng massage (2 giường có vách ngăn) và phòng tắm sục. Bấm vào một suite trên tầng 3 để mở (tiêu chuẩn) hoặc nâng hạng.</p>
    <ul class="card-list">${tiers}</ul>`;
}
