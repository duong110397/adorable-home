import { canExpand, canRotate, expansionCost, sellPrice, type ExpandAxis } from '../game/actions';
import { IMPATIENT_MS, TRASH_BEAUTY_PENALTY } from '../game/config';
import { orderChances } from '../game/orders';
import {
  DISHES,
  cellsOf,
  ITEMS,
  STAFF_DEFS,
  STAFF_ROLES,
  getDish,
  getItemDef,
  upgradesFor,
  type ItemId,
  type ItemKind,
} from '../game/data';
import { MAX_GRID, type GridSize } from '../game/grid';
import { levelFromXp, levelProgress } from '../game/levels';
import {
  chefAtStove,
  findItem,
  itemsOfKind,
  maxStaff,
  staffCount,
  orderStatus,
  staffPrice,
  type OrderStatus,
  chefPresentAt,
  effectiveBeauty,
} from '../game/selectors';
import { EXTERIOR_ITEMS, EXTERIOR_ZONES, getExteriorDef, isExteriorId, ZONE_LABELS, type ExteriorId } from '../game/exterior';
import type { GameState, Staff } from '../game/state';
import type { SyncStatus } from '../net/cloud-sync';
import { renderHotelBar, renderHotelOverview, renderHotelShop, renderHotelStaff } from './hotel-panel';
import { renderSpaBar, renderSpaOverview, renderSpaShop, renderSpaStaff } from './spa-panel';
import { itemPerks } from './upgrade-dialog';
import { exteriorArt, itemArt, staffArt } from './art';
import { skyAt, type Sky } from './daynight';
import { esc, formatDuration, formatNumber } from './format';

export type Tab = 'orders' | 'staff' | 'shop' | 'menu';

/** Nội thất (tầng 1), ngoại thất (mặt tiền + phố), tầng 2 khách sạn, tầng 3 spa. */
export type View = 'interior' | 'exterior' | 'hotel' | 'spa';

/** Tầng trên (khách sạn, spa): không đặt/dời đồ tự do, bấm vào phòng để quản lý. */
export const isUpperFloor = (view: View): view is 'hotel' | 'spa' => view === 'hotel' || view === 'spa';

export type Mode =
  | { readonly kind: 'play' }
  /** `fromEdit`: mua trong lúc sắp xếp, đặt xong (hoặc hủy) thì quay lại chế độ sắp xếp. */
  | { readonly kind: 'place'; readonly defId: ItemId | ExteriorId; readonly fromEdit?: boolean }
  | { readonly kind: 'edit'; readonly selectedUid: string | null };

export interface Floater {
  readonly tableUid: string;
  readonly amount: number;
  readonly expiresAt: number;
}

export interface RoomFloater {
  /** Tầng có phòng (mã phòng tầng 2 và tầng 3 trùng nhau). */
  readonly floor: 'hotel' | 'spa';
  readonly roomId: string;
  readonly amount: number;
  readonly expiresAt: number;
}

export interface UiState {
  /** Đang xem bên trong nhà hàng hay bên ngoài (mặt tiền, đường phố). */
  view: View;
  /** Bàn/bếp đang được bấm chọn để xem và nâng cấp. */
  inspectUid: string | null;
  /** Phòng (khách sạn hoặc spa, theo tầng đang xem) đang được bấm chọn để xem / mở / nâng hạng. */
  inspectRoomId: string | null;
  tab: Tab;
  mode: Mode;
  toast: { readonly message: string; readonly expiresAt: number } | null;
  floaters: Floater[];
  /** Tiền phòng bay lên trên phòng vừa trả phòng. */
  roomFloaters: RoomFloater[];
  account: { readonly username: string; readonly sync: SyncStatus };
  /** `null` khi trình duyệt không hỗ trợ toàn màn hình (ẩn nút). */
  fullscreen: boolean | null;
}

const SYNC_LABELS: Readonly<Record<SyncStatus, string>> = {
  saved: '☁️ Đã lưu',
  saving: '⏳ Đang lưu',
  offline: '⚠️ Chưa lưu được',
  expired: '⚠️ Hết phiên',
};

export interface Regions {
  readonly topbar: HTMLElement;
  readonly modebar: HTMLElement;
  readonly panel: HTMLElement;
  readonly toast: HTMLElement;
}

export const TABS: readonly Tab[] = ['orders', 'staff', 'shop', 'menu'];
const TAB_LABELS: Readonly<Record<Tab, string>> = {
  orders: '📋 Order',
  staff: '👥 Nhân viên',
  shop: '🛒 Mua sắm',
  menu: '📜 Thực đơn',
};

const KIND_LABELS: Readonly<Record<ItemKind, string>> = {
  table: 'Bàn ăn',
  stove: 'Bếp',
  decor: 'Trang trí',
};

const lastHtml = new WeakMap<Element, string>();

/** Chỉ ghi DOM khi nội dung thay đổi, giữ nguyên hover/focus và animation. */
function patch(el: HTMLElement, html: string): void {
  if (lastHtml.get(el) === html) return;
  lastHtml.set(el, html);
  el.innerHTML = html;
}

/**
 * Vẽ phần giao diện HTML (thanh trên, thanh chế độ, bảng điều khiển, thông báo).
 * Cảnh nội/ngoại thất do Scene3D vẽ bằng Three.js.
 */
export function render(regions: Regions, state: GameState, ui: UiState, sky: Sky = skyAt(Date.now())): void {
  patch(regions.topbar, renderTopBar(state, ui, sky));
  patch(regions.modebar, renderModeBar(state, ui));
  patch(regions.panel, renderPanel(state, ui));
  patch(regions.toast, ui.toast ? `<div class="toast" role="status">${esc(ui.toast.message)}</div>` : '');
}

function renderBeauty(state: GameState): string {
  const trash = state.trash.length;
  const beauty = effectiveBeauty(state);
  if (trash === 0) {
    return `<span class="stat" title="Độ đẹp: khách đến nhanh hơn và boa nhiều hơn">✨ ${esc(beauty)}</span>`;
  }
  return `<span class="stat stat--dirty" title="Rác làm giảm độ đẹp: khách đến thưa hơn, boa ít hơn">✨ ${esc(beauty)} <small>🗑️ ${trash}</small></span>`;
}

function renderTopBar(state: GameState, ui: UiState, sky: Sky): string {
  const minutesLeft = Math.ceil(sky.msLeft / 60_000);
  const skyChip =
    sky.phase === 'day'
      ? `<span class="stat stat--sky" title="Ngày và đêm luân phiên mỗi 30 phút">☀️ Ngày <small>còn ${minutesLeft}p</small></span>`
      : `<span class="stat stat--sky" title="Ngày và đêm luân phiên mỗi 30 phút">🌙 Đêm <small>còn ${minutesLeft}p</small></span>`;
  const { level, current, needed } = levelProgress(state.xp);
  const pct = Math.min(100, Math.floor((current / needed) * 100));
  return `
    <h1 class="brand">🍜 Nhà Hàng Vui Vẻ</h1>
    <nav class="view-switch" aria-label="Chế độ xem">
      <button class="view-switch__btn" data-action="view" data-view="interior" aria-pressed="${ui.view === 'interior'}">🏠 Tầng 1</button>
      <button class="view-switch__btn" data-action="view" data-view="exterior" aria-pressed="${ui.view === 'exterior'}">🌆 Ngoại thất</button>
      <button class="view-switch__btn" data-action="view" data-view="hotel" aria-pressed="${ui.view === 'hotel'}">🛏️ Tầng 2</button>
      ${state.hotel ? `<button class="view-switch__btn" data-action="view" data-view="spa" aria-pressed="${ui.view === 'spa'}">💆 Tầng 3</button>` : ''}
    </nav>
    <div class="stats">
      ${skyChip}
      <span class="stat stat--coins" title="Xu"><span class="coin-icon">💰</span> ${esc(formatNumber(state.coins))}</span>
      ${renderBeauty(state)}
      <span class="stat" title="Kinh nghiệm">⭐ Cấp ${level}
        <span class="xpbar"><span style="width:${pct}%"></span></span>
        <small>${current}/${needed}</small>
      </span>
      <span class="stat stat--account" title="Tài khoản">👤 ${esc(ui.account.username)}
        <small class="sync sync--${ui.account.sync}">${SYNC_LABELS[ui.account.sync]}</small>
      </span>
      ${
        isUpperFloor(ui.view)
          ? ''
          : (() => {
              const editing = ui.mode.kind === 'edit' || (ui.mode.kind === 'place' && ui.mode.fromEdit === true);
              const label = editing ? 'Xong sắp xếp' : 'Sắp xếp nhà hàng';
              return `<button class="btn ${editing ? '' : 'btn--ghost'}" data-action="toggle-edit" title="${label} (phím E)" aria-label="${label}" aria-pressed="${editing}">🛠️<span class="btn-label"> ${label}</span></button>`;
            })()
      }
      ${
        ui.fullscreen === null
          ? ''
          : (() => {
              const label = ui.fullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình';
              return `<button class="btn btn--ghost" data-action="fullscreen" title="${label} (phím F)" aria-label="${label}" aria-pressed="${ui.fullscreen}">${
                ui.fullscreen ? '🗗' : '⛶'
              }<span class="btn-label"> ${label}</span></button>`;
            })()
      }
      <button class="btn btn--ghost" data-action="logout" title="Đăng xuất" aria-label="Đăng xuất">🚪<span class="btn-label"> Đăng xuất</span></button>
    </div>`;
}

function renderModeBar(state: GameState, ui: UiState): string {
  const { mode } = ui;
  if (mode.kind === 'play') {
    if (ui.view === 'hotel') return renderHotelBar(state, ui.inspectRoomId);
    if (ui.view === 'spa') return renderSpaBar(state, ui.inspectRoomId);
    return renderInspectBar(state, ui);
  }
  if (mode.kind === 'place') {
    const def = isExteriorId(mode.defId) ? getExteriorDef(mode.defId) : getItemDef(mode.defId);
    const where = isExteriorId(mode.defId)
      ? getExteriorDef(mode.defId).zone === 'wall'
        ? 'một ô trên tường mặt tiền'
        : 'một ô trên vỉa hè trước nhà hàng'
      : cellsOf(getItemDef(mode.defId)) > 1
        ? 'ô trống (cần 2 ô liền nhau, tự xoay cho vừa)'
        : 'ô trống';
    return `<span>Chọn ${where} để đặt <b>${def.emoji} ${esc(def.name)}</b> (${esc(formatNumber(def.price))} xu).</span>
      <button class="btn btn--ghost" data-action="cancel-mode">${mode.fromEdit ? '← Quay lại sắp xếp' : 'Hủy'}</button>`;
  }
  const outside = mode.selectedUid ? state.exterior.find((e) => e.uid === mode.selectedUid) : undefined;
  if (outside) {
    const def = getExteriorDef(outside.defId);
    return `<span>Đang chọn <b>${def.emoji} ${esc(def.name)}</b>: bấm ô khác cùng khu để dời hoặc đổi chỗ.</span>
      <button class="btn btn--danger" data-action="sell">Bán (+${esc(formatNumber(Math.floor(def.price / 2)))} xu)</button>
      <button class="btn btn--ghost" data-action="cancel-mode">Xong</button>`;
  }
  const selected = mode.selectedUid ? findItem(state, mode.selectedUid) : undefined;
  if (!selected) {
    return `<span>🛠️ Sắp xếp: bấm chọn một món (bàn, bếp, đồ trang trí), rồi bấm ô trống để dời tới đó. Mua thêm đồ ở tab 🛒 Mua sắm.</span>
      <button class="btn btn--ghost" data-action="cancel-mode">Xong</button>`;
  }
  const def = getItemDef(selected.defId);
  return `<span>Đang chọn <b>${def.emoji} ${esc(def.name)}</b>: bấm ô trống để di chuyển${canRotate(selected) ? ', phím R để xoay' : ''}.</span>
    ${rotateButton(selected.uid, canRotate(selected))}
    <button class="btn btn--danger" data-action="sell">Bán (+${esc(formatNumber(sellPrice(def)))} xu)</button>
    <button class="btn btn--ghost" data-action="cancel-mode">Xong</button>`;
}

/** Nút xoay 90°: bàn đổi phía đặt ghế (khách ngồi quay mặt theo). */
function rotateButton(uid: string, enabled: boolean): string {
  return enabled
    ? `<button class="btn btn--ghost" data-action="rotate" data-uid="${esc(uid)}" title="Xoay 90° (phím R)">↻ Xoay</button>`
    : '';
}

/** Thanh thông tin khi đang chọn một bàn/bếp: công dụng hiện tại và nút nâng cấp. */
function renderInspectBar(state: GameState, ui: UiState): string {
  const item = ui.inspectUid ? findItem(state, ui.inspectUid) : undefined;
  if (!item || ui.view !== 'interior') return '';
  const def = getItemDef(item.defId);
  const extra =
    def.kind === 'stove'
      ? (() => {
          const chef = chefAtStove(state, item.uid);
          const job = state.stoveJobs[item.uid];
          const who = chef ? `${chef.name} đứng bếp` : 'chưa có đầu bếp (nấu chậm ×2)';
          return job ? `${who}, đang nấu ${getDish(job.dishId).name}` : who;
        })()
      : '';
  const upgrade = upgradesFor(item.defId).length
    ? `<button class="btn" data-action="open-upgrade" data-uid="${esc(item.uid)}">⬆️ Nâng cấp</button>`
    : '<span class="lock">👑 Cao cấp nhất</span>';
  return `<span><b>${def.emoji} ${esc(def.name)}</b> · ${esc(itemPerks(def))}${extra ? ` · ${esc(extra)}` : ''}</span>
    ${rotateButton(item.uid, canRotate(item))}
    ${upgrade}
    <button class="btn btn--ghost" data-action="close-inspect" aria-label="Bỏ chọn">✕</button>`;
}

function renderPanel(state: GameState, ui: UiState): string {
  const tabs = TABS.map(
    (tab) =>
      `<button class="tab" data-action="tab" data-tab="${tab}" aria-pressed="${ui.tab === tab}">${TAB_LABELS[tab]}</button>`,
  ).join('');

  const body = {
    orders: ui.view === 'hotel' ? renderHotelOverview : ui.view === 'spa' ? renderSpaOverview : renderOrdersTab,
    staff: renderStaffTab,
    shop: renderShopTab,
    menu: renderMenuTab,
  }[ui.tab](state, ui);
  return `<nav class="tabs">${tabs}</nav>${body}`;
}

const ORDER_STATUS_LABELS: Readonly<Record<OrderStatus, string>> = {
  queued: '🕒 Chờ nấu',
  cooking: '🔥 Đang nấu',
  ready: '✅ Chờ bưng',
};

function renderOrdersTab(state: GameState, ui: UiState): string {
  const orders = state.customers
    .flatMap((customer) => {
      const status = orderStatus(state, customer);
      return status && customer.phase.kind === 'waiting'
        ? [{ dish: getDish(customer.phase.dishId), status, patienceMs: customer.phase.patienceMs }]
        : [];
    })
    .sort((a, b) => a.patienceMs - b.patienceMs);
  const orderList = orders
    .map(
      ({ dish, status, patienceMs }) => `<li class="card${patienceMs < IMPATIENT_MS ? ' card--urgent' : ''}">
        <span class="card__emoji">${dish.emoji}</span>
        <span class="card__body">
          <span class="card__title">${esc(dish.name)}</span>
          <span class="card__meta">Khách còn kiên nhẫn ${esc(formatDuration(patienceMs))}</span>
        </span>
        <span class="lock">${ORDER_STATUS_LABELS[status]}</span>
      </li>`,
    )
    .join('');
  const queued = orders.filter((o) => o.status === 'queued').length;
  const unstaffed = itemsOfKind(state, 'stove').filter((stove) => !chefAtStove(state, stove.uid)).length;
  const hasJanitor = state.staff.some((member) => member.role === 'janitor');
  const hint =
    state.trash.length >= 3 && !hasJanitor
      ? `<p class="hint">🗑️ Sàn đang có ${state.trash.length} mẩu rác làm khách ngại tới: thuê nhân viên vệ sinh ở tab Nhân viên, hoặc bấm vào rác để nhặt.</p>`
      : unstaffed > 0
      ? `<p class="hint">🐢 ${unstaffed} bếp chưa có đầu bếp nên nấu chậm gấp đôi: thuê thêm đầu bếp ở tab Nhân viên.</p>`
      : queued >= 2
        ? '<p class="hint">💡 Order đang dồn: mua thêm bếp (bếp tự nấu được) và thuê thêm đầu bếp nhé.</p>'
        : '';
  const eating = state.customers.filter((c) => c.phase.kind === 'eating').length;

  return `
    <h2>Order đang chờ <small class="muted">(${orders.length})</small></h2>
    ${hint}
    ${orderList ? `<ul class="card-list">${orderList}</ul>` : '<p class="muted">Chưa có order nào. Khách vào ngồi sẽ gọi món.</p>'}
    <h2>Tình hình</h2>
    <ul class="facts">
      <li>😋 Đang ăn: <b>${eating}</b> · 🧽 Bàn cần dọn: <b>${Object.keys(state.bills).length}</b></li>
      <li>🗑️ Rác trên sàn: <b>${state.trash.length}</b>${state.trash.length ? ` (−${state.trash.length * TRASH_BEAUTY_PENALTY} ✨)` : ''}</li>
      <li>👥 Đã phục vụ: <b>${esc(formatNumber(state.servedTotal))}</b> khách</li>
    </ul>
    <details class="howto">
      <summary>Cách chơi</summary>
      <ol>
        <li>Khách vào từ cửa 🚪, ngồi bàn trống và gọi một món ngẫu nhiên (món rẻ hay được gọi, món cao cấp hiếm hơn).</li>
        <li>Bếp rảnh tự nhận order gấp nhất và nấu. Có đầu bếp đứng bếp thì nấu bình thường, không có thì chậm gấp đôi 🐢.</li>
        <li>Món xong để trên bếp; phục vụ đứng ở ô phía trước bếp 🍽️ lấy món, bưng ra bàn. Khách ăn xong để tiền lại.</li>
        <li>Phục vụ dọn bàn và nhận tiền 💰. Bạn cũng có thể bấm vào bàn bẩn để tự dọn.</li>
        <li>Khách chờ quá lâu sẽ bỏ về 😠: mua thêm bếp và thuê đầu bếp (chỉ thuê được khi còn bếp trống).</li>
        <li>Lên cấp để mở món mới đắt tiền hơn. Mua đồ trang trí ✨ để khách tới nhanh và boa nhiều.</li>
        <li>Khách hay để lại rác 🗑️ làm giảm độ đẹp. Thuê nhân viên vệ sinh 🧹, hoặc bấm vào rác để tự nhặt.</li>
        <li>Bấm 🛠️ Sắp xếp nhà hàng (phím E) trên thanh trên cùng: chọn đồ rồi bấm ô trống để dời, mua thêm đồ ngay khi đang sắp xếp. Nhớ chừa lối đi (đồ bị chặn sẽ hiện 🚫).</li>
      </ol>
    </details>
    <h2>Lưu trữ</h2>
    <p class="muted">Tiến trình tự lưu theo tài khoản <b>${esc(ui.account.username)}</b>: đăng nhập ở máy nào cũng chơi tiếp được. Có thể tải file lưu về để sao lưu thêm.</p>
    <div class="actions">
      <button class="btn btn--ghost" data-action="export-save">💾 Tải file lưu</button>
      <button class="btn btn--ghost" data-action="import-save">📂 Mở file lưu</button>
    </div>`;
}

function describeStaff(member: Staff, state: GameState): string {
  if (member.role === 'chef') {
    const stove = member.stationUid ? findItem(state, member.stationUid) : undefined;
    if (!stove) return 'Chưa có bếp: hãy mua thêm bếp';
    if (!chefPresentAt(state, stove)) return 'Đang tới bếp';
    const job = state.stoveJobs[stove.uid];
    return job ? `Đang nấu ${getDish(job.dishId).name} (${formatDuration(job.remainingMs)})` : 'Đứng bếp, chờ order';
  }
  if (member.role === 'janitor') {
    if (!member.task) return state.trash.length ? 'Đang rảnh' : 'Nhà hàng sạch bong ✨';
    return member.task.kind === 'sweeping' ? 'Đang quét rác' : 'Đang tới chỗ có rác';
  }
  const { task } = member;
  if (!task) return 'Đang rảnh';
  switch (task.kind) {
    case 'fetch':
      return 'Đang ra bếp lấy món';
    case 'deliver':
      return 'Đang bưng món cho khách';
    case 'to-clean':
      return 'Đang tới dọn bàn';
    case 'cleaning':
      return `Đang dọn bàn, nhận ${state.bills[task.tableUid] ?? 0} xu`;
  }
}

function renderStaffTab(state: GameState): string {
  const limit = maxStaff(state);
  const full = staffCount(state) >= limit;

  const noFreeStove = state.staff.filter((s) => s.role === 'chef').length >= itemsOfKind(state, 'stove').length;
  const hire = STAFF_ROLES.map((role) => {
    const def = STAFF_DEFS[role];
    const price = staffPrice(state, role);
    const blockedReason = role === 'chef' && noFreeStove ? '<span class="card__meta">Cần có bếp trống mới thuê được</span>' : '';
    const art = staffArt(role, `mẫu-${role}`);
    return `<li class="card">
      <span class="card__art">${art}</span>
      <span class="card__body"><span class="card__title">${esc(def.title)}</span><span class="card__meta">${esc(def.duty)}</span>${blockedReason}</span>
      <button class="btn" data-action="hire" data-role="${role}" ${full || state.coins < price || blockedReason ? 'disabled' : ''}>Thuê · 💰 ${esc(formatNumber(price))}</button>
    </li>`;
  }).join('');

  const roster = state.staff
    .map((member) => {
      const def = STAFF_DEFS[member.role];
      const art = staffArt(member.role, member.id);
      return `<li class="card">
        <span class="card__art">${art}</span>
        <span class="card__body"><span class="card__title">${esc(member.name)} · ${esc(def.title)}</span><span class="card__meta">${esc(describeStaff(member, state))}</span></span>
        <button class="btn btn--ghost" data-action="fire" data-staff="${esc(member.id)}">Cho nghỉ</button>
      </li>`;
    })
    .join('');

  return `
    <h2>Thuê nhân viên <small class="muted">(${staffCount(state)}/${limit})</small></h2>
    ${full ? '<p class="muted">Đã đủ người cho cấp hiện tại. Lên cấp để thuê thêm.</p>' : ''}
    <ul class="card-list">${hire}</ul>
    <h2>Nhân viên hiện có</h2>
    ${roster ? `<ul class="card-list">${roster}</ul>` : '<p class="muted">Chưa có nhân viên nào.</p>'}
    ${renderHotelStaff(state)}
    ${renderSpaStaff(state)}`;
}

function renderSignCard(state: GameState): string {
  const { sign } = state;
  return `<h2>Biển hiệu</h2>
    <ul class="card-list">
      <li class="card">
        <span class="card__emoji">${sign.icon}</span>
        <span class="card__body">
          <span class="card__title">${esc(sign.text)}</span>
          <span class="card__meta">Bấm biển ngoài phố để sửa, kéo để đổi chỗ treo</span>
        </span>
        <button class="btn btn--ghost" data-action="edit-sign">✏️ Sửa</button>
      </li>
    </ul>`;
}

function renderExpansionCard(state: GameState): string {
  const cost = expansionCost(state.size);
  const option = (axis: ExpandAxis, icon: string, title: string, next: GridSize, note: string) => {
    const maxed = !canExpand(state.size, axis);
    const action = maxed
      ? '<span class="lock">Đã tối đa</span>'
      : `<button class="btn" data-action="expand" data-axis="${axis}" ${state.coins < cost ? 'disabled' : ''}>💰 ${esc(formatNumber(cost))}</button>`;
    return `<li class="card${maxed ? ' card--locked' : ''}">
      <span class="card__emoji">${icon}</span>
      <span class="card__body">
        <span class="card__title">${title}</span>
        <span class="card__meta">${maxed ? '' : `Sàn thành ${next.width}×${next.height} · `}${note}</span>
      </span>
      ${action}
    </li>`;
  };
  const { width, height } = state.size;
  return `<h2>Mở rộng nhà hàng <small class="muted">(sàn ${width}×${height}, tối đa ${MAX_GRID.width}×${MAX_GRID.height})</small></h2>
    <ul class="card-list">
      ${option('width', '➡️', 'Thêm 1 cột (mở rộng ngang)', { width: width + 1, height }, 'mặt tiền dài thêm')}
      ${option('height', '⬇️', 'Thêm 1 hàng (mở rộng dọc)', { width, height: height + 1 }, 'cửa dời xuống hàng mới')}
    </ul>`;
}

function renderExteriorShop(state: GameState): string {
  const level = levelFromXp(state.xp);
  return EXTERIOR_ZONES.map((zone) => {
    const cards = EXTERIOR_ITEMS.filter((item) => item.zone === zone)
      .map((item) => {
        const locked = level < item.unlockLevel;
        const action = locked
          ? `<span class="lock">🔒 Cấp ${item.unlockLevel}</span>`
          : `<button class="btn" data-action="buy" data-item="${item.id}" ${state.coins < item.price ? 'disabled' : ''}>💰 ${esc(formatNumber(item.price))}</button>`;
        return `<li class="card${locked ? ' card--locked' : ''}">
          <span class="card__art">${exteriorArt(item.id)}</span>
          <span class="card__body"><span class="card__title">${esc(item.name)}</span><span class="card__meta">✨ +${item.beauty}</span></span>
          ${action}
        </li>`;
      })
      .join('');
    return `<h2>${ZONE_LABELS[zone]}</h2><ul class="card-list">${cards}</ul>`;
  }).join('');
}

function renderShopTab(state: GameState, ui: UiState): string {
  if (ui.view === 'hotel') return renderHotelShop(state);
  if (ui.view === 'spa') return renderSpaShop(state);
  if (ui.view === 'exterior') {
    return `<p class="muted">🌆 Đồ trang trí ngoại thất làm nhà hàng đẹp hơn ✨, khách tới đông hơn.</p>
      ${renderExteriorShop(state)}${renderSignCard(state)}
      <p class="muted">Muốn mua bàn, bếp, mở rộng nhà hàng? Chuyển sang <button class="link-btn" data-action="view" data-view="interior">🏠 Tầng 1</button>.</p>`;
  }
  return renderExpansionCard(state) + renderInteriorShop(state) +
    `<p class="muted">Muốn trang trí mặt tiền, đổi biển hiệu? Chuyển sang <button class="link-btn" data-action="view" data-view="exterior">🌆 Ngoại thất</button>.</p>`;
}

function renderInteriorShop(state: GameState): string {
  const level = levelFromXp(state.xp);
  const kinds: readonly ItemKind[] = ['table', 'stove', 'decor'];
  return kinds
    .map((kind) => {
      const cards = ITEMS.filter((item) => item.kind === kind)
        .map((item) => {
          const locked = level < item.unlockLevel;
          const extra =
            item.kind === 'stove'
              ? `${itemPerks(item)} · cần ô trống phía trước`
              : item.kind === 'table'
                ? cellsOf(item) > 1
                  ? `💑 2 khách ngồi cạnh nhau · chiếm 2 ô · ${itemPerks(item)}`
                  : itemPerks(item)
                : `✨ +${item.beauty}`;
          const action = locked
            ? `<span class="lock">🔒 Cấp ${item.unlockLevel}</span>`
            : `<button class="btn" data-action="buy" data-item="${item.id}" ${state.coins < item.price ? 'disabled' : ''}>💰 ${esc(formatNumber(item.price))}</button>`;
          return `<li class="card${locked ? ' card--locked' : ''}">
            <span class="card__art">${itemArt(item.id)}</span>
            <span class="card__body"><span class="card__title">${esc(item.name)}</span><span class="card__meta">${esc(extra)}</span></span>
            ${action}
          </li>`;
        })
        .join('');
      return `<h2>${KIND_LABELS[kind]}</h2><ul class="card-list">${cards}</ul>`;
    })
    .join('');
}

function renderMenuTab(state: GameState): string {
  const level = levelFromXp(state.xp);
  const chances = new Map(orderChances(state.xp).map(({ dish, chance }) => [dish.id, chance]));
  const cards = DISHES.map((dish) => {
    const locked = level < dish.unlockLevel;
    const chance = chances.get(dish.id);
    return `<li class="card${locked ? ' card--locked' : ''}">
      <span class="card__emoji">${dish.emoji}</span>
      <span class="card__body">
        <span class="card__title">${esc(dish.name)}</span>
        <span class="card__meta">⏱️ Nấu ${esc(formatDuration(dish.cookSeconds * 1000))} · 💰 ${dish.price} xu/suất</span>
      </span>
      ${locked ? `<span class="lock">🔒 Cấp ${dish.unlockLevel}</span>` : `<span class="lock" title="Tỉ lệ khách gọi món này">🎲 ${Math.round((chance ?? 0) * 100)}%</span>`}
    </li>`;
  }).join('');
  return `<h2>Thực đơn</h2>
    <p class="muted">Khách gọi ngẫu nhiên các món đã mở khóa; món càng cao cấp càng ít được gọi.</p>
    <ul class="card-list">${cards}</ul>`;
}
