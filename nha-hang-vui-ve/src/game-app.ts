import {
  buyItem,
  collectTable,
  fireStaff,
  buyExterior,
  expandRestaurant,
  hireStaff,
  moveExterior,
  pickUpTrash,
  relocateItem,
  updateSign,
  sellExterior,
  sellItem,
  upgradeItem,
  type ActionResult,
} from './game/actions';
import { STEP_MS } from './game/config';
import { getExteriorDef, isExteriorId, zoneOf, type ExteriorZone } from './game/exterior';
import { getItemDef, isItemId, isStaffRole, STAFF_DEFS } from './game/data';
import { advance, type GameEvent } from './game/engine';
import { levelFromXp } from './game/levels';
import { deserialize, exportSave, MAX_SAVE_CHARS, parseGameState } from './game/save';
import { exteriorAt, findItem, itemAt, trashAt, unreachableItems } from './game/selectors';
import type { GameState } from './game/state';
import { archiveSave, GUEST_SAVE_KEY, saveGame, userSaveKey } from './game/storage';
import { api } from './net/api';
import { CloudSync, type SyncStatus } from './net/cloud-sync';
import type { StartingProgress } from './progress';
import type { PublicUser, SaveRecord } from './shared/api';
import { enableDrag } from './ui/drag';
import { skyAt, type Phase, type Sky } from './ui/daynight';
import { bump, confetti, confettiSmall, dropIn, flyCoin } from './ui/effects';
import { openUpgradeDialog } from './ui/upgrade-dialog';
import { openSignEditor } from './ui/sign-editor';
import { mountExterior, ZONE_ROW, zoneFromRow } from './ui/exterior-view';
import { formatNumber } from './ui/format';
import { TABS, mountFloor, render, type Regions, type Tab, type UiState, type View } from './ui/render';

const LOCAL_SAVE_INTERVAL_MS = 5_000;
const CLOUD_SAVE_INTERVAL_MS = 15_000;
const LOGOUT_FLUSH_TIMEOUT_MS = 5_000;
const TOAST_MS = 2_800;
const FLOATER_MS = 1_200;
/** Không báo "khách bỏ về" dồn dập. */
const ANGRY_TOAST_COOLDOWN_MS = 10_000;

const SYNC_MESSAGES: Readonly<Record<SyncStatus, string>> = {
  saved: '',
  saving: '',
  offline: '⚠️ Chưa lưu được lên máy chủ. Tiến trình vẫn được giữ trên máy này và sẽ tự đồng bộ lại.',
  expired: '⚠️ Phiên đăng nhập đã hết hạn. Hãy tải lại trang và đăng nhập để tiếp tục lưu.',
};

function requireElement(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el;
}

export interface GameAppOptions {
  readonly user: PublicUser;
  readonly progress: StartingProgress;
  readonly storage: Storage | null;
}

export function startGameApp({ user, progress, storage }: GameAppOptions): void {
  const root = requireElement('app');
  root.hidden = false;

  const floor = mountFloor(requireElement('floor'));
  const exterior = mountExterior(requireElement('exterior'), floor.wall.querySelector('.wall__sign'), {
    onEditSign: () => editSign(),
    onMoveSign: (x) => {
      apply(updateSign(state, { x }));
      tick();
    },
  });
  const regions: Regions = {
    topbar: requireElement('topbar'),
    modebar: requireElement('modebar'),
    panel: requireElement('panel'),
    toast: requireElement('toast'),
    scene: requireElement('scene'),
    floorView: floor,
    exterior,
    agentElements: new Map(),
  };
  const ui: UiState = {
    view: 'interior',
    inspectUid: null,
    tab: 'orders',
    mode: { kind: 'play' },
    toast: null,
    floaters: [],
    account: { username: user.username, sync: 'saved' },
    drag: null,
    fullscreen: document.fullscreenEnabled ? document.fullscreenElement !== null : null,
  };
  const localKey = userSaveKey(user.username);
  /** Hiệu ứng chờ chạy sau lần vẽ kế tiếp (cần vị trí phần tử mới nhất trên màn hình). */
  let pendingEffects: Array<() => void> = [];
  const afterRender = (effect: () => void): void => {
    pendingEffects.push(effect);
  };
  const tileAt = (x: number, y: number): HTMLElement | undefined => regions.floorView.tiles[y * state.size.width + x];
  const slotAt = (zone: ExteriorZone, slot: number): HTMLElement | null =>
    regions.exterior.root.querySelector(`[data-action="ext-slot"][data-x="${slot}"][data-y="${ZONE_ROW[zone]}"]`);
  const coinStat = (): Element | null => regions.topbar.querySelector('.stat--coins');

  /** Đồng xu bay từ bàn lên ô xu, ô xu nảy khi tới nơi. */
  function coinsFromTable(tableUid: string): void {
    const table = findItem(state, tableUid);
    const from = table && tileAt(table.x, table.y);
    const to = coinStat();
    if (from && to) flyCoin(from, to, () => bump(coinStat()));
  }
  let lastAngryToastAt = 0;
  let loggingOut = false;

  const showToast = (message: string): void => {
    ui.toast = { message, expiresAt: Date.now() + TOAST_MS };
  };

  const cloud = new CloudSync({
    revision: progress.revision,
    onStatus: (status) => {
      ui.account = { ...ui.account, sync: status };
      const message = SYNC_MESSAGES[status];
      if (message) showToast(message);
    },
    onConflict: (save) => adoptServerSave(save),
    onFirstSaved: () => {
      if (progress.adoptedGuestSave && storage) archiveSave(storage, GUEST_SAVE_KEY);
    },
  });

  let state: GameState = catchUp(progress.state);
  if (progress.message) showToast(progress.message);
  if (progress.needsUpload) cloud.queue(state);

  function catchUp(saved: GameState): GameState {
    const { state: caughtUp, events } = advance(saved, Date.now());
    const earned = events.reduce((sum, e) => (e.kind === 'paid' ? sum + e.amount : sum), 0);
    if (earned > 0) showToast(`Chào mừng trở lại! Lúc bạn vắng mặt nhân viên đã thu ${formatNumber(earned)} xu.`);
    return caughtUp;
  }

  function adoptServerSave(save: SaveRecord): void {
    const serverState = parseGameState(save.state);
    if (!serverState) return;
    state = advance(serverState, Date.now()).state;
    ui.mode = { kind: 'play' };
    saveLocal();
    showToast('🔄 Tiến trình vừa được cập nhật từ thiết bị khác.');
  }

  function saveLocal(): void {
    if (storage) saveGame(storage, localKey, state);
  }

  function persist(): void {
    saveLocal();
    cloud.queue(state);
  }

  function commit(next: GameState): void {
    const before = levelFromXp(state.xp);
    const after = levelFromXp(next.xp);
    state = next;
    if (after > before) {
      showToast(`🎉 Lên cấp ${after}! Có thêm món mới, đồ mới và chỗ cho nhân viên.`);
      afterRender(() => confetti());
    }
  }

  function apply(result: ActionResult, successMessage?: string): boolean {
    if (!result.ok) {
      showToast(result.error);
      return false;
    }
    commit(result.state);
    persist();
    if (successMessage) showToast(successMessage);
    return true;
  }

  /** Dời/đổi chỗ đồ vật; nhắc nếu việc này chặn lối đi của nhân viên hoặc khách. */
  function relocate(uid: string, x: number, y: number): boolean {
    const blockedBefore = unreachableItems(state).size;
    const from = findItem(state, uid);
    if (!apply(relocateItem(state, uid, x, y))) return false;
    afterRender(() => {
      dropIn(tileAt(x, y) ?? null);
      // Đổi chỗ: món kia cũng vừa được dời về chỗ cũ.
      if (from && itemAt(state, from.x, from.y)) dropIn(tileAt(from.x, from.y) ?? null);
    });
    if (unreachableItems(state).size > blockedBefore) {
      showToast('⚠️ Có đồ bị chặn lối đi (🚫): nhân viên và khách không tới được. Hãy chừa đường đi nhé.');
    }
    return true;
  }

  function editSign(): void {
    openSignEditor(state.sign, (draft) => {
      const result = updateSign(state, draft);
      if (!result.ok) return result.error;
      apply(result, '🪧 Đã treo biển hiệu mới!');
      tick();
      return null;
    });
  }

  function toggleFullscreen(): void {
    const request = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    request.catch((error: unknown) => {
      console.warn('Không chuyển được chế độ toàn màn hình:', error);
      showToast('Trình duyệt không cho phép toàn màn hình lúc này.');
    });
  }

  function exportToFile(): void {
    const blob = new Blob([exportSave(state)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `nha-hang-vui-ve-${user.username}-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('💾 Đã tải file lưu về máy.');
  }

  async function importFromFile(file: File): Promise<void> {
    if (file.size > MAX_SAVE_CHARS) {
      showToast('File quá lớn, không phải file lưu của game.');
      return;
    }
    const imported = deserialize(await file.text());
    if (!imported) {
      showToast('File lưu không hợp lệ.');
      return;
    }
    if (!window.confirm('Thay nhà hàng hiện tại của tài khoản bằng dữ liệu trong file?')) return;
    state = { ...imported, lastUpdatedAt: Date.now() };
    persist();
    showToast('📂 Đã mở file lưu!');
  }

  function pickImportFile(): void {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) return;
      importFromFile(file)
        .catch((error: unknown) => {
          console.error('Lỗi khi mở file lưu:', error);
          showToast('Không đọc được file lưu.');
        })
        .finally(tick);
    });
    input.click();
  }

  async function logout(): Promise<void> {
    if (loggingOut) return;
    loggingOut = true;
    showToast('Đang lưu và đăng xuất…');
    tick();
    saveLocal();
    const timeout = new Promise<void>((resolve) => window.setTimeout(resolve, LOGOUT_FLUSH_TIMEOUT_MS));
    await Promise.race([cloud.flush(state), timeout]);
    if (cloud.currentStatus === 'offline' && !window.confirm('Chưa lưu được lên máy chủ. Vẫn đăng xuất? (Tiến trình còn giữ trên máy này.)')) {
      loggingOut = false;
      return;
    }
    await api.logout().catch((error: unknown) => console.warn('Lỗi khi đăng xuất:', error));
    window.location.reload();
  }

  function handleEvents(events: readonly GameEvent[], now: number): void {
    for (const event of events) {
      if (event.kind === 'paid') {
        ui.floaters.push({ tableUid: event.tableUid, amount: event.amount, expiresAt: now + FLOATER_MS });
        afterRender(() => coinsFromTable(event.tableUid));
      } else if (now - lastAngryToastAt > ANGRY_TOAST_COOLDOWN_MS) {
        lastAngryToastAt = now;
        showToast('😠 Có khách chờ lâu quá nên bỏ về. Thuê thêm phục vụ hoặc nấu thêm món nhé!');
      }
    }
  }

  let lastSkyPhase: Phase | null = null;

  /** Báo khi trời chuyển ngày ↔ đêm (bỏ qua lần đầu mở game). */
  function announceSky(sky: Sky): void {
    if (lastSkyPhase && sky.phase !== lastSkyPhase) {
      showToast(sky.phase === 'night' ? '🌙 Màn đêm buông xuống, phố lên đèn.' : '☀️ Bình minh rồi, một ngày mới bắt đầu!');
    }
    lastSkyPhase = sky.phase;
  }

  function tick(): void {
    const now = Date.now();
    const sky = skyAt(now);
    announceSky(sky);
    const { state: next, events } = advance(state, now);
    commit(next);
    handleEvents(events, now);
    ui.floaters = ui.floaters.filter((f) => f.expiresAt > now);
    if (ui.toast && ui.toast.expiresAt <= now) ui.toast = null;
    const added = render(regions, state, ui, sky);
    if (added.length) for (const tile of added) dropIn(tile);
    const effects = pendingEffects;
    pendingEffects = [];
    for (const effect of effects) effect();
  }

  function handleTileClick(x: number, y: number): void {
    const { mode } = ui;
    const item = itemAt(state, x, y);
    // Bấm chỗ khác thì bỏ chọn bàn/bếp đang xem.
    if (!item || item.uid !== ui.inspectUid) ui.inspectUid = null;

    if (mode.kind === 'place') {
      if (isExteriorId(mode.defId)) return;
      const def = getItemDef(mode.defId);
      if (apply(buyItem(state, mode.defId, x, y), `Đã đặt ${def.name}.`)) {
        ui.mode = { kind: 'play' };
        afterRender(() => dropIn(tileAt(x, y) ?? null));
      }
      return;
    }

    if (mode.kind === 'edit') {
      if (!item && mode.selectedUid) {
        if (relocate(mode.selectedUid, x, y)) ui.mode = { kind: 'edit', selectedUid: null };
      } else if (item) {
        ui.mode = { kind: 'edit', selectedUid: item.uid === mode.selectedUid ? null : item.uid };
      }
      return;
    }

    if (!item) {
      const trash = trashAt(state, x, y);
      if (trash && apply(pickUpTrash(state, trash.id), '🧹 Đã nhặt rác.')) afterRender(() => bump(tileAt(x, y) ?? null));
      return;
    }
    const def = getItemDef(item.defId);
    if (def.kind === 'table' && state.bills[item.uid] !== undefined) {
      const amount = state.bills[item.uid] ?? 0;
      if (apply(collectTable(state, item.uid))) {
        ui.floaters.push({ tableUid: item.uid, amount, expiresAt: Date.now() + FLOATER_MS });
        afterRender(() => coinsFromTable(item.uid));
      }
      return;
    }
    // Bấm bàn/bếp: chọn để xem và hiện nút ⬆️ nâng cấp; bấm lần nữa để bỏ chọn.
    if (def.kind === 'table' || def.kind === 'stove') {
      ui.inspectUid = ui.inspectUid === item.uid ? null : item.uid;
    }
  }

  const isTab = (value: unknown): value is Tab => TABS.some((tab) => tab === value);

  /** Bấm một ô ngoại thất: đặt đồ vừa mua, hoặc chọn/dời đồ khi đang sắp xếp. */
  function handleSlotClick(zone: ExteriorZone, slot: number): void {
    const { mode } = ui;
    const item = exteriorAt(state, zone, slot);
    if (mode.kind === 'place') {
      if (!isExteriorId(mode.defId)) return;
      const def = getExteriorDef(mode.defId);
      if (def.zone !== zone) {
        showToast(def.zone === 'wall' ? `${def.name} treo trên tường mặt tiền.` : `${def.name} đặt trên vỉa hè.`);
        return;
      }
      if (apply(buyExterior(state, mode.defId, slot), `Đã đặt ${def.name}.`)) {
        ui.mode = { kind: 'play' };
        afterRender(() => dropIn(slotAt(zone, slot)));
      }
      return;
    }
    if (mode.kind === 'edit') {
      const selected = mode.selectedUid ? state.exterior.find((e) => e.uid === mode.selectedUid) : undefined;
      if (selected && !item) {
        if (apply(moveExterior(state, selected.uid, slot))) {
          ui.mode = { kind: 'edit', selectedUid: null };
          afterRender(() => dropIn(slotAt(zone, slot)));
        }
      } else if (item) {
        ui.mode = { kind: 'edit', selectedUid: item.uid === mode.selectedUid ? null : item.uid };
      }
      return;
    }
    if (item) showToast(`${getExteriorDef(item.defId).name} · ✨ +${getExteriorDef(item.defId).beauty}. Kéo để đổi chỗ.`);
  }

  function switchView(view: View): void {
    if (ui.view === view) return;
    ui.view = view;
    ui.inspectUid = null;
    // Đang đặt đồ của cảnh kia thì hủy cho khỏi nhầm.
    if (ui.mode.kind === 'place' && isExteriorId(ui.mode.defId) !== (view === 'exterior')) ui.mode = { kind: 'play' };
    if (ui.mode.kind === 'edit') ui.mode = { kind: 'edit', selectedUid: null };
  }

  function handleAction(el: HTMLElement): void {
    const { dataset } = el;
    switch (dataset.action) {
      case 'tile':
        handleTileClick(Number(dataset.x), Number(dataset.y));
        break;
      case 'open-upgrade': {
        const item = dataset.uid ? findItem(state, dataset.uid) : undefined;
        if (!item) break;
        openUpgradeDialog(state, item, (to) => {
          const from = getItemDef(item.defId);
          const result = upgradeItem(state, item.uid, to);
          if (!result.ok) return result.error;
          apply(result, `⬆️ Đã nâng cấp ${from.name} lên ${getItemDef(to).name}!`);
          ui.inspectUid = null;
          tick();
          dropIn(tileAt(item.x, item.y) ?? null);
          confettiSmall(tileAt(item.x, item.y) ?? null);
          return null;
        });
        break;
      }
      case 'close-inspect':
        ui.inspectUid = null;
        break;
      case 'ext-slot':
        handleSlotClick(zoneFromRow(Number(dataset.y)), Number(dataset.x));
        break;
      case 'view':
        if (dataset.view === 'interior' || dataset.view === 'exterior') switchView(dataset.view);
        break;
      case 'expand':
        if (dataset.axis === 'width' || dataset.axis === 'height') {
          apply(
            expandRestaurant(state, dataset.axis),
            dataset.axis === 'width' ? '🏗️ Nhà hàng rộng thêm 1 cột!' : '🏗️ Nhà hàng sâu thêm 1 hàng, cửa đã dời xuống!',
          );
        }
        break;
      case 'tab':
        if (isTab(dataset.tab)) ui.tab = dataset.tab;
        break;
      case 'buy':
        if (isItemId(dataset.item)) {
          switchView('interior');
          ui.mode = { kind: 'place', defId: dataset.item };
        } else if (isExteriorId(dataset.item)) {
          switchView('exterior');
          ui.mode = { kind: 'place', defId: dataset.item };
        }
        break;
      case 'hire':
        if (isStaffRole(dataset.role)) {
          apply(hireStaff(state, dataset.role), `Đã thuê ${STAFF_DEFS[dataset.role].title.toLowerCase()} mới!`);
        }
        break;
      case 'fire': {
        const member = state.staff.find((s) => s.id === dataset.staff);
        if (member && window.confirm(`Cho ${member.name} nghỉ việc? Tiền thuê không được hoàn lại.`)) {
          apply(fireStaff(state, member.id));
        }
        break;
      }
      case 'toggle-edit':
        ui.mode = ui.mode.kind === 'edit' ? { kind: 'play' } : { kind: 'edit', selectedUid: null };
        break;
      case 'sell': {
        const uid = ui.mode.kind === 'edit' ? ui.mode.selectedUid : null;
        if (!uid) break;
        const outside = state.exterior.some((e) => e.uid === uid);
        if (apply(outside ? sellExterior(state, uid) : sellItem(state, uid), 'Đã bán.')) {
          ui.mode = { kind: 'edit', selectedUid: null };
        }
        break;
      }
      case 'cancel-mode':
        ui.mode = { kind: 'play' };
        break;
      case 'fullscreen':
        toggleFullscreen();
        break;
      case 'edit-sign':
        editSign();
        break;
      case 'export-save':
        exportToFile();
        break;
      case 'import-save':
        pickImportFile();
        break;
      case 'logout':
        void logout();
        break;
    }
  }

  // Kéo thả đồ ngoại thất giữa các ô cùng khu (tường ↔ tường, vỉa hè ↔ vỉa hè).
  enableDrag(regions.exterior.slotsHost, {
    cellSelector: '[data-action="ext-slot"]',
    pickItem: (x, y) => (ui.mode.kind === 'place' ? null : (exteriorAt(state, zoneFromRow(y), x)?.uid ?? null)),
    onDragChange: (drag) => {
      ui.drag = drag;
      render(regions, state, ui);
    },
    onDrop: (uid, to) => {
      const item = state.exterior.find((e) => e.uid === uid);
      if (!item || zoneFromRow(to.y) !== zoneOf(item) || item.slot === to.x) {
        if (item && zoneFromRow(to.y) !== zoneOf(item)) showToast('Đồ treo tường chỉ đặt trên tường, đồ vỉa hè chỉ đặt trên vỉa hè.');
        return;
      }
      if (apply(moveExterior(state, uid, to.x))) afterRender(() => dropIn(slotAt(zoneFromRow(to.y), to.x)));
      if (ui.mode.kind === 'edit') ui.mode = { kind: 'edit', selectedUid: null };
      tick();
    },
  });

  enableDrag(floor.grid, {
    pickItem: (x, y) => (ui.mode.kind === 'place' ? null : (itemAt(state, x, y)?.uid ?? null)),
    onDragChange: (drag) => {
      ui.drag = drag;
      render(regions, state, ui);
    },
    onDrop: (uid, to) => {
      const item = findItem(state, uid);
      if (!item || (item.x === to.x && item.y === to.y)) return;
      relocate(uid, to.x, to.y);
      if (ui.mode.kind === 'edit') ui.mode = { kind: 'edit', selectedUid: null };
      tick();
    },
  });

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-action]') : null;
    if (!target || !root.contains(target) || (target instanceof HTMLButtonElement && target.disabled)) return;
    handleAction(target);
    tick();
  });

  document.addEventListener('fullscreenchange', () => {
    ui.fullscreen = document.fullscreenElement !== null;
    tick();
  });

  // Phím F: bật/tắt toàn màn hình (bỏ qua khi đang gõ chữ, ví dụ tên biển hiệu).
  document.addEventListener('keydown', (event) => {
    const typing = event.target instanceof HTMLElement && event.target.closest('input, textarea, [contenteditable], dialog');
    if (event.key.toLowerCase() !== 'f' || typing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (ui.fullscreen === null) return;
    event.preventDefault();
    toggleFullscreen();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    ui.inspectUid = null;
    ui.mode = { kind: 'play' };
    tick();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') persist();
  });
  window.addEventListener('pagehide', () => {
    saveLocal();
    if (!loggingOut) cloud.sendOnExit(state);
  });

  tick();
  window.setInterval(tick, STEP_MS);
  window.setInterval(saveLocal, LOCAL_SAVE_INTERVAL_MS);
  window.setInterval(() => cloud.queue(state), CLOUD_SAVE_INTERVAL_MS);
}
