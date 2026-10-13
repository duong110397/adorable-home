import {
  buyItem,
  collectTable,
  fireStaff,
  hireStaff,
  moveItem,
  sellItem,
  setStoveRecipe,
  type ActionResult,
} from './game/actions';
import { STEP_MS } from './game/config';
import { getItemDef, isDishId, isItemId, isStaffRole, STAFF_DEFS } from './game/data';
import { advance, type GameEvent } from './game/engine';
import { levelFromXp } from './game/levels';
import { deserialize, exportSave, MAX_SAVE_CHARS, parseGameState } from './game/save';
import { itemAt } from './game/selectors';
import type { GameState } from './game/state';
import { archiveSave, GUEST_SAVE_KEY, saveGame, userSaveKey } from './game/storage';
import { api } from './net/api';
import { CloudSync, type SyncStatus } from './net/cloud-sync';
import type { StartingProgress } from './progress';
import type { PublicUser, SaveRecord } from './shared/api';
import { formatNumber } from './ui/format';
import { TABS, mountFloor, render, type Regions, type Tab, type UiState } from './ui/render';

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
  const regions: Regions = {
    topbar: requireElement('topbar'),
    modebar: requireElement('modebar'),
    panel: requireElement('panel'),
    modal: requireElement('modal'),
    toast: requireElement('toast'),
    tiles: floor.tiles,
    agentLayer: floor.agentLayer,
    agentElements: new Map(),
  };
  const ui: UiState = {
    tab: 'counter',
    mode: { kind: 'play' },
    recipeStoveUid: null,
    toast: null,
    floaters: [],
    account: { username: user.username, sync: 'saved' },
  };
  const localKey = userSaveKey(user.username);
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
    ui.recipeStoveUid = null;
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
    if (after > before) showToast(`🎉 Lên cấp ${after}! Có thêm món mới, đồ mới và chỗ cho nhân viên.`);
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
      } else if (now - lastAngryToastAt > ANGRY_TOAST_COOLDOWN_MS) {
        lastAngryToastAt = now;
        showToast('😠 Có khách chờ lâu quá nên bỏ về. Thuê thêm phục vụ hoặc nấu thêm món nhé!');
      }
    }
  }

  function tick(): void {
    const now = Date.now();
    const { state: next, events } = advance(state, now);
    commit(next);
    handleEvents(events, now);
    ui.floaters = ui.floaters.filter((f) => f.expiresAt > now);
    if (ui.toast && ui.toast.expiresAt <= now) ui.toast = null;
    render(regions, state, ui);
  }

  function handleTileClick(x: number, y: number): void {
    const { mode } = ui;
    const item = itemAt(state, x, y);

    if (mode.kind === 'place') {
      const def = getItemDef(mode.defId);
      if (apply(buyItem(state, mode.defId, x, y), `Đã đặt ${def.name}.`)) ui.mode = { kind: 'play' };
      return;
    }

    if (mode.kind === 'edit') {
      if (!item && mode.selectedUid) {
        if (apply(moveItem(state, mode.selectedUid, x, y))) ui.mode = { kind: 'edit', selectedUid: null };
      } else if (item) {
        ui.mode = { kind: 'edit', selectedUid: item.uid === mode.selectedUid ? null : item.uid };
      }
      return;
    }

    if (!item) return;
    const def = getItemDef(item.defId);
    if (def.kind === 'stove') {
      ui.recipeStoveUid = item.uid;
    } else if (def.kind === 'table' && state.bills[item.uid] !== undefined) {
      const amount = state.bills[item.uid] ?? 0;
      if (apply(collectTable(state, item.uid))) {
        ui.floaters.push({ tableUid: item.uid, amount, expiresAt: Date.now() + FLOATER_MS });
      }
    }
  }

  const isTab = (value: unknown): value is Tab => TABS.some((tab) => tab === value);

  function handleAction(el: HTMLElement): void {
    const { dataset } = el;
    switch (dataset.action) {
      case 'tile':
        handleTileClick(Number(dataset.x), Number(dataset.y));
        break;
      case 'set-recipe': {
        if (!ui.recipeStoveUid) break;
        const dishId = isDishId(dataset.dish) ? dataset.dish : null;
        if (apply(setStoveRecipe(state, ui.recipeStoveUid, dishId))) ui.recipeStoveUid = null;
        break;
      }
      case 'close-modal':
        ui.recipeStoveUid = null;
        break;
      case 'tab':
        if (isTab(dataset.tab)) ui.tab = dataset.tab;
        break;
      case 'buy':
        if (isItemId(dataset.item)) {
          ui.mode = { kind: 'place', defId: dataset.item };
          ui.recipeStoveUid = null;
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
      case 'sell':
        if (ui.mode.kind === 'edit' && ui.mode.selectedUid && apply(sellItem(state, ui.mode.selectedUid), 'Đã bán.')) {
          ui.mode = { kind: 'edit', selectedUid: null };
        }
        break;
      case 'cancel-mode':
        ui.mode = { kind: 'play' };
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

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-action]') : null;
    if (!target || !root.contains(target) || (target instanceof HTMLButtonElement && target.disabled)) return;
    handleAction(target);
    tick();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    ui.recipeStoveUid = null;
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
