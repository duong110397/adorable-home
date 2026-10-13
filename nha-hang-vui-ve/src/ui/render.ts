import { sellPrice } from '../game/actions';
import { GRID_HEIGHT, GRID_WIDTH } from '../game/config';
import {
  DISHES,
  ITEMS,
  STAFF_DEFS,
  STAFF_ROLES,
  getDish,
  getItemDef,
  type ItemDef,
  type ItemId,
  type ItemKind,
} from '../game/data';
import { isDoor } from '../game/grid';
import { levelFromXp, levelProgress } from '../game/levels';
import {
  chefAtStove,
  counterTotal,
  findItem,
  itemAt,
  itemsOfKind,
  maxStaff,
  staffPrice,
  totalBeauty,
} from '../game/selectors';
import type { GameState, PlacedItem, Staff } from '../game/state';
import type { SyncStatus } from '../net/cloud-sync';
import { renderAgents } from './agents';
import { chefArt, dirtyDishesArt, doorArt, itemArt, waiterArt } from './art';
import { esc, formatDuration, formatNumber } from './format';

export type Tab = 'counter' | 'staff' | 'shop' | 'menu';

export type Mode =
  | { readonly kind: 'play' }
  | { readonly kind: 'place'; readonly defId: ItemId }
  | { readonly kind: 'edit'; readonly selectedUid: string | null };

export interface Floater {
  readonly tableUid: string;
  readonly amount: number;
  readonly expiresAt: number;
}

export interface UiState {
  tab: Tab;
  mode: Mode;
  recipeStoveUid: string | null;
  toast: { readonly message: string; readonly expiresAt: number } | null;
  floaters: Floater[];
  account: { readonly username: string; readonly sync: SyncStatus };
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
  readonly modal: HTMLElement;
  readonly toast: HTMLElement;
  readonly tiles: readonly HTMLButtonElement[];
  readonly agentLayer: HTMLElement;
  readonly agentElements: Map<string, HTMLElement>;
}

export const TABS: readonly Tab[] = ['counter', 'staff', 'shop', 'menu'];
const TAB_LABELS: Readonly<Record<Tab, string>> = {
  counter: '🍱 Quầy',
  staff: '👥 Nhân viên',
  shop: '🛒 Mua sắm',
  menu: '📜 Thực đơn',
};
/** Số hàng trên cùng được lát gạch bếp (chỉ để trang trí). */
const KITCHEN_ROWS = 2;

const KIND_LABELS: Readonly<Record<ItemKind, string>> = {
  table: 'Bàn ăn',
  stove: 'Bếp',
  counter: 'Quầy món',
  decor: 'Trang trí',
};

/** Tạo lưới ô và lớp nhân vật phủ lên trên. */
export function mountFloor(floor: HTMLElement): { tiles: HTMLButtonElement[]; agentLayer: HTMLElement } {
  floor.style.setProperty('--cols', String(GRID_WIDTH));
  floor.style.setProperty('--rows', String(GRID_HEIGHT));

  const wall = document.createElement('div');
  wall.className = 'floor__wall';
  wall.setAttribute('aria-hidden', 'true');
  wall.innerHTML = `
    <span class="wall__window"></span>
    <span class="wall__lamp"></span>
    <span class="wall__sign">🍜 Nhà Hàng Vui Vẻ</span>
    <span class="wall__lamp"></span>
    <span class="wall__window"></span>`;

  const grid = document.createElement('div');
  grid.className = 'floor__grid';
  const tiles: HTMLButtonElement[] = [];
  for (let y = 0; y < GRID_HEIGHT; y++) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.dataset.action = 'tile';
      tile.dataset.x = String(x);
      tile.dataset.y = String(y);
      grid.append(tile);
      tiles.push(tile);
    }
  }

  const agentLayer = document.createElement('div');
  agentLayer.className = 'floor__agents';
  const stage = document.createElement('div');
  stage.className = 'floor__stage';
  stage.append(grid, agentLayer);
  floor.append(wall, stage);
  return { tiles, agentLayer };
}

const lastHtml = new WeakMap<Element, string>();

/** Chỉ ghi DOM khi nội dung thay đổi, giữ nguyên hover/focus và animation. */
function patch(el: HTMLElement, html: string): void {
  if (lastHtml.get(el) === html) return;
  lastHtml.set(el, html);
  el.innerHTML = html;
}

export function render(regions: Regions, state: GameState, ui: UiState): void {
  patch(regions.topbar, renderTopBar(state, ui));
  patch(regions.modebar, renderModeBar(state, ui));
  for (const tile of regions.tiles) {
    const view = renderTile(state, ui, Number(tile.dataset.x), Number(tile.dataset.y));
    patch(tile, view.html);
    if (tile.className !== view.className) tile.className = view.className;
    if (tile.getAttribute('aria-label') !== view.label) tile.setAttribute('aria-label', view.label);
  }
  renderAgents(regions.agentLayer, state, regions.agentElements);
  patch(regions.panel, renderPanel(state, ui));
  patch(regions.modal, renderRecipeModal(state, ui));
  patch(regions.toast, ui.toast ? `<div class="toast" role="status">${esc(ui.toast.message)}</div>` : '');
}

function renderTopBar(state: GameState, ui: UiState): string {
  const { level, current, needed } = levelProgress(state.xp);
  const pct = Math.min(100, Math.floor((current / needed) * 100));
  return `
    <h1 class="brand">🍜 Nhà Hàng Vui Vẻ</h1>
    <div class="stats">
      <span class="stat" title="Xu">💰 ${esc(formatNumber(state.coins))}</span>
      <span class="stat" title="Độ đẹp: khách đến nhanh hơn và boa nhiều hơn">✨ ${esc(totalBeauty(state))}</span>
      <span class="stat" title="Kinh nghiệm">⭐ Cấp ${level}
        <span class="xpbar"><span style="width:${pct}%"></span></span>
        <small>${current}/${needed}</small>
      </span>
      <span class="stat stat--account" title="Tài khoản">👤 ${esc(ui.account.username)}
        <small class="sync sync--${ui.account.sync}">${SYNC_LABELS[ui.account.sync]}</small>
      </span>
      <button class="btn btn--ghost" data-action="logout">Đăng xuất</button>
    </div>`;
}

function renderModeBar(state: GameState, ui: UiState): string {
  const { mode } = ui;
  if (mode.kind === 'play') return '';
  if (mode.kind === 'place') {
    const def = getItemDef(mode.defId);
    return `<span>Chọn ô trống để đặt <b>${def.emoji} ${esc(def.name)}</b> (${esc(formatNumber(def.price))} xu).</span>
      <button class="btn btn--ghost" data-action="cancel-mode">Hủy</button>`;
  }
  const selected = mode.selectedUid ? findItem(state, mode.selectedUid) : undefined;
  if (!selected) {
    return `<span>🛠️ Chế độ sắp xếp: bấm vào một đồ vật để chọn. Nhớ chừa lối đi cho nhân viên và khách.</span>
      <button class="btn btn--ghost" data-action="cancel-mode">Xong</button>`;
  }
  const def = getItemDef(selected.defId);
  return `<span>Đang chọn <b>${def.emoji} ${esc(def.name)}</b>: bấm ô trống để di chuyển.</span>
    <button class="btn btn--danger" data-action="sell">Bán (+${esc(formatNumber(sellPrice(def)))} xu)</button>
    <button class="btn btn--ghost" data-action="cancel-mode">Xong</button>`;
}

interface TileView {
  readonly className: string;
  readonly html: string;
  readonly label: string;
}

function renderTile(state: GameState, ui: UiState, x: number, y: number): TileView {
  const classes = ['tile', y < KITCHEN_ROWS ? 'tile--kitchen' : 'tile--dining'];
  if ((x + y) % 2 === 1) classes.push('tile--alt');

  if (isDoor(x, y)) {
    classes.push('tile--door');
    return { className: classes.join(' '), html: doorArt(), label: 'Cửa ra vào' };
  }

  const item = itemAt(state, x, y);
  if (!item) {
    const isTarget = ui.mode.kind === 'place' || (ui.mode.kind === 'edit' && ui.mode.selectedUid !== null);
    if (isTarget) classes.push('tile--target');
    return { className: classes.join(' '), html: '', label: `Ô trống (${x + 1}, ${y + 1})` };
  }

  if (ui.mode.kind === 'edit' && ui.mode.selectedUid === item.uid) classes.push('tile--selected');
  const view = renderItem(state, ui, item, getItemDef(item.defId));
  classes.push(...view.classes);
  return { className: classes.join(' '), html: view.html, label: view.label };
}

function renderItem(
  state: GameState,
  ui: UiState,
  item: PlacedItem,
  def: ItemDef,
): { classes: string[]; html: string; label: string } {
  const icon = itemArt(def.id);

  switch (def.kind) {
    case 'stove': {
      const recipe = state.stoveRecipes[item.uid];
      if (!recipe) {
        return {
          classes: ['tile--attention'],
          html: `${icon}<span class="tile__hint">Chọn món</span>`,
          label: `${def.name}: chưa chọn món, bấm để chọn`,
        };
      }
      const dish = getDish(recipe);
      const task = chefAtStove(state, item.uid)?.task;
      const cookingIcon = itemArt(def.id, { cooking: task?.kind === 'cooking' });
      const progress =
        task?.kind === 'cooking'
          ? `<span class="progress"><span style="width:${Math.floor((1 - task.remainingMs / task.totalMs) * 20) * 5}%"></span></span>`
          : '';
      return {
        classes: [],
        html: `${cookingIcon}<span class="tile__badge">${dish.emoji}</span>${progress}`,
        label: `${def.name}: nấu ${dish.name}${task?.kind === 'cooking' ? `, còn ${formatDuration(task.remainingMs)}` : ''}. Bấm để đổi món`,
      };
    }
    case 'counter': {
      const total = counterTotal(state);
      return {
        classes: total === 0 ? ['tile--attention'] : [],
        html: `${icon}<span class="tile__hint">${total} suất</span>`,
        label: `${def.name}: ${total} suất trên quầy`,
      };
    }
    case 'table': {
      const floaters = ui.floaters
        .filter((f) => f.tableUid === item.uid)
        .map((f) => `<span class="floater">+${esc(f.amount)}💰</span>`)
        .join('');
      const bill = state.bills[item.uid];
      if (bill !== undefined) {
        return {
          classes: ['tile--dirty'],
          html: `${icon}${dirtyDishesArt()}<span class="tile__hint">💰${bill}</span>${floaters}`,
          label: `${def.name}: bàn bẩn, ${bill} xu chờ nhận. Bấm để tự dọn`,
        };
      }
      return { classes: [], html: `${icon}${floaters}`, label: def.name };
    }
    case 'decor':
      return { classes: [], html: icon, label: def.name };
  }
}

function renderPanel(state: GameState, ui: UiState): string {
  const tabs = TABS.map(
    (tab) =>
      `<button class="tab" data-action="tab" data-tab="${tab}" aria-pressed="${ui.tab === tab}">${TAB_LABELS[tab]}</button>`,
  ).join('');

  const body = {
    counter: renderCounterTab,
    staff: renderStaffTab,
    shop: renderShopTab,
    menu: renderMenuTab,
  }[ui.tab](state, ui);
  return `<nav class="tabs">${tabs}</nav>${body}`;
}

function renderCounterTab(state: GameState, ui: UiState): string {
  const stock = DISHES.filter((dish) => (state.counter[dish.id] ?? 0) > 0)
    .map(
      (dish) => `<li class="card">
        <span class="card__emoji">${dish.emoji}</span>
        <span class="card__body"><span class="card__title">${esc(dish.name)}</span></span>
        <b>×${state.counter[dish.id] ?? 0}</b>
      </li>`,
    )
    .join('');
  const waiting = state.customers.filter((c) => c.phase.kind === 'waiting').length;
  const eating = state.customers.filter((c) => c.phase.kind === 'eating').length;

  return `
    <h2>Quầy món</h2>
    ${stock ? `<ul class="card-list">${stock}</ul>` : '<p class="muted">Quầy trống. Bấm vào bếp để chọn món, đầu bếp sẽ tự nấu.</p>'}
    <h2>Tình hình</h2>
    <ul class="facts">
      <li>🙋 Đang chờ món: <b>${waiting}</b> · 😋 Đang ăn: <b>${eating}</b></li>
      <li>🧽 Bàn cần dọn: <b>${Object.keys(state.bills).length}</b></li>
      <li>👥 Đã phục vụ: <b>${esc(formatNumber(state.servedTotal))}</b> khách</li>
    </ul>
    <details class="howto">
      <summary>Cách chơi</summary>
      <ol>
        <li>Bấm vào bếp 🔥 để chọn món. Đầu bếp tự nấu (trừ tiền vốn) rồi bê lên quầy 🍱.</li>
        <li>Khách vào từ cửa 🚪, ngồi bàn trống và gọi món có trên quầy.</li>
        <li>Phục vụ lấy món ở quầy, bưng ra bàn. Khách ăn xong để tiền lại.</li>
        <li>Phục vụ dọn bàn và nhận tiền 💰. Bạn cũng có thể bấm vào bàn bẩn để tự dọn.</li>
        <li>Khách chờ quá lâu sẽ bỏ về 😠, hãy thuê đủ nhân viên.</li>
        <li>Dùng tiền thuê thêm người, mua bàn, bếp và đồ trang trí ✨.</li>
      </ol>
    </details>
    <div class="actions">
      <button class="btn btn--ghost" data-action="toggle-edit">🛠️ Sắp xếp nhà hàng</button>
    </div>
    <h2>Lưu trữ</h2>
    <p class="muted">Tiến trình tự lưu theo tài khoản <b>${esc(ui.account.username)}</b>: đăng nhập ở máy nào cũng chơi tiếp được. Có thể tải file lưu về để sao lưu thêm.</p>
    <div class="actions">
      <button class="btn btn--ghost" data-action="export-save">💾 Tải file lưu</button>
      <button class="btn btn--ghost" data-action="import-save">📂 Mở file lưu</button>
    </div>`;
}

function describeStaff(member: Staff, state: GameState): string {
  const { task } = member;
  if (!task) return 'Đang rảnh';
  switch (task.kind) {
    case 'to-stove':
      return 'Đang tới bếp';
    case 'cooking':
      return `Đang nấu ${getDish(task.dishId).name} (${formatDuration(task.remainingMs)})`;
    case 'to-counter':
      return `Bê ${getDish(task.dishId).name} lên quầy`;
    case 'fetch':
      return 'Đang lấy món ở quầy';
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
  const full = state.staff.length >= limit;

  const hire = STAFF_ROLES.map((role) => {
    const def = STAFF_DEFS[role];
    const price = staffPrice(state, role);
    const art = role === 'chef' ? chefArt('mẫu-đầu-bếp') : waiterArt('mẫu-phục-vụ');
    return `<li class="card">
      <span class="card__art">${art}</span>
      <span class="card__body"><span class="card__title">${esc(def.title)}</span><span class="card__meta">${esc(def.duty)}</span></span>
      <button class="btn" data-action="hire" data-role="${role}" ${full || state.coins < price ? 'disabled' : ''}>Thuê · 💰 ${esc(formatNumber(price))}</button>
    </li>`;
  }).join('');

  const roster = state.staff
    .map((member) => {
      const def = STAFF_DEFS[member.role];
      const art = member.role === 'chef' ? chefArt(member.id) : waiterArt(member.id);
      return `<li class="card">
        <span class="card__art">${art}</span>
        <span class="card__body"><span class="card__title">${esc(member.name)} · ${esc(def.title)}</span><span class="card__meta">${esc(describeStaff(member, state))}</span></span>
        <button class="btn btn--ghost" data-action="fire" data-staff="${esc(member.id)}">Cho nghỉ</button>
      </li>`;
    })
    .join('');

  return `
    <h2>Thuê nhân viên <small class="muted">(${state.staff.length}/${limit})</small></h2>
    ${full ? '<p class="muted">Đã đủ người cho cấp hiện tại. Lên cấp để thuê thêm.</p>' : ''}
    <ul class="card-list">${hire}</ul>
    <h2>Nhân viên hiện có</h2>
    ${roster ? `<ul class="card-list">${roster}</ul>` : '<p class="muted">Chưa có nhân viên nào.</p>'}`;
}

function renderShopTab(state: GameState): string {
  const level = levelFromXp(state.xp);
  const kinds: readonly ItemKind[] = ['table', 'stove', 'counter', 'decor'];
  return kinds
    .map((kind) => {
      const cards = ITEMS.filter((item) => item.kind === kind)
        .map((item) => {
          const locked = level < item.unlockLevel;
          const extra =
            item.kind === 'stove'
              ? `Tốc độ nấu ×${item.cookSpeed}`
              : item.beauty > 0
                ? `✨ +${item.beauty}`
                : item.kind === 'table'
                  ? 'Thêm chỗ ngồi'
                  : 'Thêm chỗ lấy món';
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
  const cards = DISHES.map((dish) => {
    const locked = level < dish.unlockLevel;
    return `<li class="card${locked ? ' card--locked' : ''}">
      <span class="card__emoji">${dish.emoji}</span>
      <span class="card__body">
        <span class="card__title">${esc(dish.name)}</span>
        <span class="card__meta">⏱️ ${esc(formatDuration(dish.cookSeconds * 1000))} · Vốn ${dish.cost} · ${dish.servings} suất × ${dish.pricePerServing} xu</span>
      </span>
      ${locked ? `<span class="lock">🔒 Cấp ${dish.unlockLevel}</span>` : ''}
    </li>`;
  }).join('');
  return `<h2>Thực đơn</h2><ul class="card-list">${cards}</ul>`;
}

function renderRecipeModal(state: GameState, ui: UiState): string {
  if (!ui.recipeStoveUid) return '';
  const stove = findItem(state, ui.recipeStoveUid);
  const def = stove && getItemDef(stove.defId);
  if (!stove || !def || def.kind !== 'stove') return '';

  const level = levelFromXp(state.xp);
  const current = state.stoveRecipes[stove.uid];
  const options = DISHES.map((dish) => {
    const locked = level < dish.unlockLevel;
    const cookMs = (dish.cookSeconds * 1000) / def.cookSpeed;
    const control = locked
      ? `<span class="lock">🔒 Cấp ${dish.unlockLevel}</span>`
      : current === dish.id
        ? '<span class="lock">✅ Đang chọn</span>'
        : `<button class="btn" data-action="set-recipe" data-dish="${dish.id}">Chọn</button>`;
    return `<li class="card${locked ? ' card--locked' : ''}">
      <span class="card__emoji">${dish.emoji}</span>
      <span class="card__body">
        <span class="card__title">${esc(dish.name)}</span>
        <span class="card__meta">⏱️ ${esc(formatDuration(cookMs))} · Vốn ${dish.cost} · ${dish.servings} suất × ${dish.pricePerServing} xu</span>
      </span>
      ${control}
    </li>`;
  }).join('');

  const stockCount = itemsOfKind(state, 'counter').length;
  return `<div class="modal-backdrop" data-action="close-modal"></div>
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="recipe-title">
      <div class="modal__head">
        <h2 id="recipe-title">${def.emoji} Món cho ${esc(def.name)}</h2>
        <button class="btn btn--ghost" data-action="close-modal" aria-label="Đóng">✕</button>
      </div>
      <p class="muted">Đầu bếp sẽ tự nấu món này mỗi khi quầy sắp hết${stockCount === 0 ? ' (cần có quầy món)' : ''}.</p>
      <ul class="card-list">${options}</ul>
      ${current ? '<div class="actions"><button class="btn btn--ghost" data-action="set-recipe" data-dish="">Tắt bếp</button></div>' : ''}
    </div>`;
}
