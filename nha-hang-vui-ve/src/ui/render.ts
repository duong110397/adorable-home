import { canExpand, expansionCost, relocateItem, sellPrice, type ExpandAxis } from '../game/actions';
import { IMPATIENT_MS, TRASH_BEAUTY_PENALTY } from '../game/config';
import { orderChances } from '../game/orders';
import {
  DISHES,
  ITEMS,
  STAFF_DEFS,
  STAFF_ROLES,
  getDish,
  getItemDef,
  upgradesFor,
  type ItemDef,
  type ItemId,
  type ItemKind,
} from '../game/data';
import { isDoorTile, MAX_GRID, tileKey, type GridSize } from '../game/grid';
import { pickupSpots } from '../game/stations';
import { UNSTAFFED_COOK_RATE } from '../game/sim/stoves';
import { levelFromXp, levelProgress } from '../game/levels';
import {
  chefAtStove,
  findItem,
  itemAt,
  itemsOfKind,
  maxStaff,
  orderStatus,
  readyDishesAt,
  staffPrice,
  type OrderStatus,
  chefPresentAt,
  effectiveBeauty,
  trashAt,
  unreachableItems,
} from '../game/selectors';
import { EXTERIOR_ITEMS, EXTERIOR_ZONES, getExteriorDef, isExteriorId, ZONE_LABELS, type ExteriorId } from '../game/exterior';
import type { GameState, PlacedItem, Staff } from '../game/state';
import type { SyncStatus } from '../net/cloud-sync';
import type { DragState } from './drag';
import { renderAgents } from './agents';
import { itemPerks } from './upgrade-dialog';
import type { ExteriorView } from './exterior-view';
import { chairArt, chefArt, customerSeatedArt, dirtyDishesArt, doorArt, exteriorArt, itemArt, skylineArt, staffArt, trashArt } from './art';
import { skyAt, type Sky } from './daynight';
import { esc, formatDuration, formatNumber } from './format';

export type Tab = 'orders' | 'staff' | 'shop' | 'menu';

export type View = 'interior' | 'exterior';

export type Mode =
  | { readonly kind: 'play' }
  | { readonly kind: 'place'; readonly defId: ItemId | ExteriorId }
  | { readonly kind: 'edit'; readonly selectedUid: string | null };

export interface Floater {
  readonly tableUid: string;
  readonly amount: number;
  readonly expiresAt: number;
}

export interface UiState {
  /** Đang xem bên trong nhà hàng hay bên ngoài (mặt tiền, đường phố). */
  view: View;
  /** Bàn/bếp đang được bấm chọn để xem và nâng cấp. */
  inspectUid: string | null;
  tab: Tab;
  mode: Mode;
  toast: { readonly message: string; readonly expiresAt: number } | null;
  floaters: Floater[];
  account: { readonly username: string; readonly sync: SyncStatus };
  drag: DragState | null;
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
  /** Khung chứa cả hai cảnh; giữ biến CSS bầu trời (--darkness…) cho cả nội thất lẫn ngoại thất. */
  readonly scene: HTMLElement;
  readonly floorView: FloorView;
  readonly exterior: ExteriorView;
  readonly agentElements: Map<string, HTMLElement>;
}

export const TABS: readonly Tab[] = ['orders', 'staff', 'shop', 'menu'];
const TAB_LABELS: Readonly<Record<Tab, string>> = {
  orders: '📋 Order',
  staff: '👥 Nhân viên',
  shop: '🛒 Mua sắm',
  menu: '📜 Thực đơn',
};
/** Số hàng trên cùng được lát gạch bếp (chỉ để trang trí). */
const KITCHEN_ROWS = 2;

const KIND_LABELS: Readonly<Record<ItemKind, string>> = {
  table: 'Bàn ăn',
  stove: 'Bếp',
  decor: 'Trang trí',
};

/** Bầu trời ngoại cảnh: lớp màu ngày/ráng/đêm, sao, mặt trời, mặt trăng, mây, nhà phố xa. */
export function skyMarkup(): string {
  return `
    <div class="sky__layer sky__layer--day"></div>
    <div class="sky__layer sky__layer--glow"></div>
    <div class="sky__layer sky__layer--night"></div>
    <div class="sky__stars"></div>
    <div class="sky__sun"><i class="sky__rays"></i></div>
    <div class="sky__moon"></div>
    <div class="sky__clouds">
      <i class="sky-cloud" style="--top:12%;--size:1;--speed:95s;--delay:-20s"></i>
      <i class="sky-cloud" style="--top:30%;--size:0.7;--speed:70s;--delay:-55s"></i>
      <i class="sky-cloud" style="--top:6%;--size:0.55;--speed:120s;--delay:-90s"></i>
      <i class="sky-cloud" style="--top:22%;--size:0.85;--speed:85s;--delay:-5s"></i>
    </div>
    ${skylineArt()}`;
}

/** Phần nội thất: tường trong nhà hàng + sàn (lưới ô) + lớp nhân vật. */
export interface FloorView {
  readonly floor: HTMLElement;
  readonly wall: HTMLElement;
  readonly grid: HTMLElement;
  readonly agentLayer: HTMLElement;
  /** Ô sàn theo thứ tự hàng: chỉ số = y * width + x. Được dựng lại khi mở rộng. */
  readonly tiles: HTMLButtonElement[];
  size: GridSize | null;
}

export function mountFloor(floor: HTMLElement): FloorView {
  const wall = document.createElement('div');
  wall.className = 'floor__wall';
  wall.setAttribute('aria-hidden', 'true');
  wall.innerHTML = `
    <span class="wall__window"><i class="wall__cloud"></i><i class="wall__cloud wall__cloud--slow"></i></span>
    <span class="wall__lamp"></span>
    <span class="wall__sign">🍜 Nhà Hàng Vui Vẻ</span>
    <span class="wall__lamp"></span>
    <span class="wall__window"><i class="wall__cloud wall__cloud--slow"></i><i class="wall__cloud"></i></span>`;

  const grid = document.createElement('div');
  grid.className = 'floor__grid';
  const agentLayer = document.createElement('div');
  agentLayer.className = 'floor__agents';
  const stage = document.createElement('div');
  stage.className = 'floor__stage';
  stage.append(grid, agentLayer);
  floor.append(wall, stage);
  return { floor, wall, grid, agentLayer, tiles: [], size: null };
}

/**
 * Dựng lại lưới ô khi kích thước sàn đổi (mở rộng nhà hàng). Trả về các ô mới thêm
 * (để chạy hiệu ứng), hoặc mảng rỗng nếu không đổi.
 */
function syncFloorSize(view: FloorView, size: GridSize): HTMLButtonElement[] {
  const previous = view.size;
  if (previous && previous.width === size.width && previous.height === size.height) return [];
  view.size = { ...size };
  view.floor.style.setProperty('--cols', String(size.width));
  view.floor.style.setProperty('--rows', String(size.height));
  // Điện thoại: tường cao theo tỉ lệ chiều ngang (máy tính tính theo --tile trong CSS).
  view.wall.style.aspectRatio = `${size.width} / 0.85`;

  view.tiles.length = 0;
  view.grid.replaceChildren();
  const added: HTMLButtonElement[] = [];
  for (let y = 0; y < size.height; y++) {
    for (let x = 0; x < size.width; x++) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.dataset.action = 'tile';
      tile.dataset.x = String(x);
      tile.dataset.y = String(y);
      view.grid.append(tile);
      view.tiles.push(tile);
      if (previous && (x >= previous.width || y >= previous.height)) added.push(tile);
    }
  }
  return added;
}

const lastHtml = new WeakMap<Element, string>();

/** Chỉ ghi DOM khi nội dung thay đổi, giữ nguyên hover/focus và animation. */
function patch(el: HTMLElement, html: string): void {
  if (lastHtml.get(el) === html) return;
  lastHtml.set(el, html);
  el.innerHTML = html;
}

/** Đưa trạng thái bầu trời vào biến CSS; CSS lo vị trí mặt trời/trăng, màu trời, độ tối. */
function applySky(floor: HTMLElement, sky: Sky): void {
  const vars: Record<string, string> = {
    '--darkness': sky.darkness.toFixed(3),
    '--glow': sky.glow.toFixed(3),
    '--sun-x': `${sky.sun.x.toFixed(2)}%`,
    '--sun-y': `${sky.sun.y.toFixed(2)}%`,
    '--moon-x': `${sky.moon.x.toFixed(2)}%`,
    '--moon-y': `${sky.moon.y.toFixed(2)}%`,
  };
  for (const [name, value] of Object.entries(vars)) {
    if (floor.style.getPropertyValue(name) !== value) floor.style.setProperty(name, value);
  }
  if (floor.dataset.time !== sky.time) floor.dataset.time = sky.time;
  if (floor.dataset.phase !== sky.phase) floor.dataset.phase = sky.phase;
}

/**
 * Vẽ một khung hình. Trả về các ô sàn mới thêm (nếu nhà hàng vừa mở rộng) để chạy hiệu ứng.
 * Chỉ vẽ cảnh đang xem (nội thất hoặc ngoại thất); game vẫn chạy ở cả hai.
 */
export function render(regions: Regions, state: GameState, ui: UiState, sky: Sky = skyAt(Date.now())): HTMLButtonElement[] {
  patch(regions.topbar, renderTopBar(state, ui, sky));
  patch(regions.modebar, renderModeBar(state, ui));
  applySky(regions.scene, sky);
  if (regions.scene.dataset.view !== ui.view) regions.scene.dataset.view = ui.view;
  const added = syncFloorSize(regions.floorView, state.size);
  regions.exterior.renderSign(state.sign);
  if (ui.view === 'interior') renderInterior(regions, state, ui);
  else regions.exterior.render(state, ui);
  patch(regions.panel, renderPanel(state, ui));
  patch(regions.toast, ui.toast ? `<div class="toast" role="status">${esc(ui.toast.message)}</div>` : '');
  return added;
}

function renderInterior(regions: Regions, state: GameState, ui: UiState): void {
  const ctx: TileContext = { blocked: unreachableItems(state), pickups: pickupSpots(state) };
  for (const tile of regions.floorView.tiles) {
    const view = renderTile(state, ui, ctx, Number(tile.dataset.x), Number(tile.dataset.y));
    patch(tile, view.html);
    if (view.progress === undefined) tile.style.removeProperty('--progress');
    else tile.style.setProperty('--progress', view.progress.toFixed(1));
    if (tile.className !== view.className) tile.className = view.className;
    if (tile.getAttribute('aria-label') !== view.label) tile.setAttribute('aria-label', view.label);
  }
  renderAgents(regions.floorView.agentLayer, state, regions.agentElements);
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
      <button class="view-switch__btn" data-action="view" data-view="interior" aria-pressed="${ui.view === 'interior'}">🏠 Nội thất</button>
      <button class="view-switch__btn" data-action="view" data-view="exterior" aria-pressed="${ui.view === 'exterior'}">🌆 Ngoại thất</button>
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
  if (mode.kind === 'play') return renderInspectBar(state, ui);
  if (mode.kind === 'place') {
    const def = isExteriorId(mode.defId) ? getExteriorDef(mode.defId) : getItemDef(mode.defId);
    const where = isExteriorId(mode.defId)
      ? getExteriorDef(mode.defId).zone === 'wall'
        ? 'một ô trên tường mặt tiền'
        : 'một ô trên vỉa hè trước nhà hàng'
      : 'ô trống';
    return `<span>Chọn ${where} để đặt <b>${def.emoji} ${esc(def.name)}</b> (${esc(formatNumber(def.price))} xu).</span>
      <button class="btn btn--ghost" data-action="cancel-mode">Hủy</button>`;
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
    return `<span>🛠️ Sắp xếp: kéo thả đồ vật để di chuyển, thả lên đồ khác để đổi chỗ. Hoặc bấm chọn một món rồi bấm ô trống.</span>
      <button class="btn btn--ghost" data-action="cancel-mode">Xong</button>`;
  }
  const def = getItemDef(selected.defId);
  return `<span>Đang chọn <b>${def.emoji} ${esc(def.name)}</b>: bấm ô trống để di chuyển.</span>
    <button class="btn btn--danger" data-action="sell">Bán (+${esc(formatNumber(sellPrice(def)))} xu)</button>
    <button class="btn btn--ghost" data-action="cancel-mode">Xong</button>`;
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
    ${upgrade}
    <button class="btn btn--ghost" data-action="close-inspect" aria-label="Bỏ chọn">✕</button>`;
}

interface TileView {
  readonly className: string;
  readonly html: string;
  readonly label: string;
  /**
   * Tiến độ nấu 0–100, truyền qua biến CSS `--progress` thay vì nhúng vào HTML: nội dung ô
   * giữ nguyên trong lúc nấu nên các hiệu ứng (khói, món nảy lên) không bị chạy lại.
   */
  readonly progress?: number;
}

interface TileContext {
  /** Bàn/bếp bị chặn lối đi. */
  readonly blocked: ReadonlySet<string>;
  /** Ô lấy món phía trước bếp, phải để trống. */
  readonly pickups: ReadonlySet<string>;
}

/** Ô đang được kéo tới có thả được không: thử dời thật (không lưu) để dùng đúng luật của game. */
function dropClass(state: GameState, drag: DragState | null, x: number, y: number): string | null {
  if (!drag?.over || drag.over.x !== x || drag.over.y !== y) return null;
  return relocateItem(state, drag.uid, x, y).ok ? 'tile--drop-ok' : 'tile--drop-bad';
}

function renderTile(state: GameState, ui: UiState, ctx: TileContext, x: number, y: number): TileView {
  const classes = ['tile', y < KITCHEN_ROWS ? 'tile--kitchen' : 'tile--dining'];
  if ((x + y) % 2 === 1) classes.push('tile--alt');
  const drop = dropClass(state, ui.drag, x, y);
  if (drop) classes.push(drop);

  if (isDoorTile(state.size, x, y)) {
    classes.push('tile--door');
    return { className: classes.join(' '), html: doorArt(), label: 'Cửa ra vào' };
  }

  const item = itemAt(state, x, y);
  if (!item) {
    const isTarget = ui.mode.kind === 'place' || (ui.mode.kind === 'edit' && ui.mode.selectedUid !== null);
    if (isTarget) classes.push('tile--target');
    const trash = trashAt(state, x, y);
    const trashHtml = trash ? `<span class="tile__trash">${trashArt(trash.kind)}</span>` : '';
    if (trash) classes.push('tile--has-trash');
    const trashLabel = trash ? '. Có rác, bấm để nhặt' : '';
    // Ô lấy món trước bếp: không vẽ gì riêng, chỉ ghi chú cho trình đọc màn hình.
    if (ctx.pickups.has(tileKey({ x, y }))) {
      return {
        className: classes.join(' '),
        html: trashHtml,
        label: `Chỗ phục vụ lấy món (phía trước bếp)${trashLabel}`,
      };
    }
    return { className: classes.join(' '), html: trashHtml, label: `Ô trống (${x + 1}, ${y + 1})${trashLabel}` };
  }

  if (ui.mode.kind === 'edit' && ui.mode.selectedUid === item.uid) classes.push('tile--selected');
  if (ui.mode.kind !== 'place') classes.push('tile--movable');
  if (ui.drag?.uid === item.uid) classes.push('tile--drag-source');
  const view = renderItem(state, ui, item, getItemDef(item.defId));
  classes.push(...view.classes);
  // Bàn/bếp đang được chọn: hiện nút ⬆️ thay bằng đồ cao cấp hơn (hoặc 👑 nếu đã cao cấp nhất).
  let upgradeHtml = '';
  if (ui.mode.kind === 'play' && ui.inspectUid === item.uid) {
    classes.push('tile--inspect');
    upgradeHtml = upgradesFor(item.defId).length
      ? `<span class="tile__upgrade" data-action="open-upgrade" data-uid="${esc(item.uid)}" title="Thay bằng loại cao cấp hơn">⬆️</span>`
      : '<span class="tile__upgrade tile__upgrade--max" title="Đã là loại cao cấp nhất">👑</span>';
  }
  if (ctx.blocked.has(item.uid)) {
    classes.push('tile--blocked');
    return {
      className: classes.join(' '),
      html: `${view.html}<span class="tile__warn" title="Bị chặn lối đi">🚫</span>${upgradeHtml}`,
      label: `${view.label}. Bị chặn lối đi, nhân viên và khách không tới được`,
    };
  }
  return {
    className: classes.join(' '),
    html: view.html + upgradeHtml,
    label: view.label,
    ...(view.progress === undefined ? {} : { progress: view.progress }),
  };
}

function renderItem(
  state: GameState,
  ui: UiState,
  item: PlacedItem,
  def: ItemDef,
): { classes: string[]; html: string; label: string; progress?: number } {
  const icon = itemArt(def.id);

  switch (def.kind) {
    case 'stove': {
      const job = state.stoveJobs[item.uid];
      const chef = chefPresentAt(state, item);
      const ready = readyDishesAt(state, item.uid);
      const readyBadge = ready.length
        ? `<span class="tile__ready" title="Món chờ phục vụ lấy">${ready
            .slice(0, 3)
            .map((c) => (c.phase.kind === 'waiting' ? getDish(c.phase.dishId).emoji : ''))
            .join('')}${ready.length > 3 ? `+${ready.length - 3}` : ''}</span>`
        : '';
      const readyLabel = ready.length ? `, ${ready.length} món chờ phục vụ lấy` : '';
      // Đầu bếp đứng trong ô bếp, vẽ phía sau bếp.
      const chefHtml = chef ? `<span class="stove__chef">${chefArt(chef.id)}</span>` : '';
      const nameTag = chef ? `<span class="stove__name">${esc(chef.name)}</span>` : '';
      const slowBadge = chef ? '' : '<span class="tile__slow" title="Không có đầu bếp: nấu chậm gấp đôi">🐢×2</span>';
      const who = chef ? `${chef.name} đứng bếp` : 'không có đầu bếp, nấu chậm gấp đôi';
      if (job) {
        const dish = getDish(job.dishId);
        const leftMs = job.remainingMs / (chef ? 1 : UNSTAFFED_COOK_RATE);
        return {
          classes: ['tile--stove', 'tile--cooking'],
          html: `${chefHtml}${itemArt(def.id, { cooking: true })}<span class="steam"><i></i><i></i><i></i></span>
            ${nameTag}${slowBadge}<span class="tile__badge">${dish.emoji}</span>
            <span class="progress"><span></span></span>${readyBadge}`,
          label: `${def.name}: ${who}, đang nấu ${dish.name}, còn ${formatDuration(leftMs)}${readyLabel}`,
          progress: Math.min(100, Math.max(0, (1 - job.remainingMs / job.totalMs) * 100)),
        };
      }
      return {
        classes: ['tile--stove'],
        html: `${chefHtml}${icon}${nameTag}${slowBadge}${readyBadge}`,
        label: `${def.name}: ${who}, đang rảnh${readyLabel}`,
      };
    }
    case 'table': {
      const floaters = ui.floaters
        .filter((f) => f.tableUid === item.uid)
        .map((f) => `<span class="floater">+${esc(f.amount)}<span class="floater__coin">🪙</span></span>`)
        .join('');
      // Ghế tựa sau bàn; khách đang gọi món/ăn ngồi trên ghế, bàn vẽ đè phía trước che phần chân.
      const chair = `<span class="table__chair">${chairArt(def.id)}</span>`;
      const guest = state.customers.find(
        (c) => c.tableUid === item.uid && (c.phase.kind === 'waiting' || c.phase.kind === 'eating'),
      );
      const bill = state.bills[item.uid];
      if (bill !== undefined) {
        return {
          classes: ['tile--table', 'tile--dirty'],
          html: `${chair}${icon}${dirtyDishesArt()}<span class="tile__hint">💰${bill}</span>${floaters}`,
          label: `${def.name}: bàn bẩn, ${bill} xu chờ nhận. Bấm để tự dọn`,
        };
      }
      if (guest && (guest.phase.kind === 'waiting' || guest.phase.kind === 'eating')) {
        const dish = getDish(guest.phase.dishId);
        const eating = guest.phase.kind === 'eating';
        const impatient = guest.phase.kind === 'waiting' && guest.phase.patienceMs < IMPATIENT_MS;
        const bubble = eating ? '😋' : `${impatient ? '😤' : '💭'}${dish.emoji}`;
        const classes = ['tile--table', 'tile--occupied'];
        if (eating) classes.push('tile--eating');
        if (impatient) classes.push('tile--impatient');
        return {
          classes,
          html: `${chair}<span class="table__guest">${customerSeatedArt(guest.id)}</span>${icon}
            ${eating ? `<span class="table__dish">${dish.emoji}</span>` : ''}
            <span class="table__bubble">${bubble}</span>${floaters}`,
          label: eating ? `${def.name}: khách đang ăn ${dish.name}` : `${def.name}: khách đang chờ ${dish.name}`,
        };
      }
      return { classes: ['tile--table'], html: `${chair}${icon}${floaters}`, label: def.name };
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
    orders: renderOrdersTab,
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
        <li>Kéo thả đồ vật bất cứ lúc nào để sắp xếp lại; thả lên đồ khác để đổi chỗ. Nhớ chừa lối đi (đồ bị chặn sẽ hiện 🚫).</li>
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
  const full = state.staff.length >= limit;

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
    <h2>Thuê nhân viên <small class="muted">(${state.staff.length}/${limit})</small></h2>
    ${full ? '<p class="muted">Đã đủ người cho cấp hiện tại. Lên cấp để thuê thêm.</p>' : ''}
    <ul class="card-list">${hire}</ul>
    <h2>Nhân viên hiện có</h2>
    ${roster ? `<ul class="card-list">${roster}</ul>` : '<p class="muted">Chưa có nhân viên nào.</p>'}`;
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
  if (ui.view === 'exterior') {
    return `<p class="muted">🌆 Đồ trang trí ngoại thất làm nhà hàng đẹp hơn ✨, khách tới đông hơn.</p>
      ${renderExteriorShop(state)}${renderSignCard(state)}
      <p class="muted">Muốn mua bàn, bếp, mở rộng nhà hàng? Chuyển sang <button class="link-btn" data-action="view" data-view="interior">🏠 Nội thất</button>.</p>`;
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
                ? itemPerks(item)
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
