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
  rotateItem,
  updateSign,
  sellExterior,
  sellItem,
  upgradeItem,
  type ActionResult,
} from './game/actions';
import { buildHotel, cleanRoom, fireHotelStaff, hireHotelStaff, openRoom, upgradeRoom } from './game/hotel/actions';
import { isHotelStaffRole } from './game/hotel/config';
import { hotelLayout, roomAt } from './game/hotel/layout';
import { roomLabel } from './ui/hotel-panel';
import { buildSpa, changeTowels, fireTherapist, hireTherapist, openCabin, toggleSpecialService, upgradeCabin } from './game/spa/actions';
import { cabinLabel, suiteAt } from './game/spa/layout';
import { isTherapistGender } from './game/spa/config';
import { STEP_MS } from './game/config';
import { getExteriorDef, isExteriorId, type ExteriorZone } from './game/exterior';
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
import { skyAt, type Phase, type Sky } from './ui/daynight';
import { bump, confetti, confettiSmall, flyCoin } from './ui/effects';
import { openUpgradeDialog } from './ui/upgrade-dialog';
import { openSignEditor } from './ui/sign-editor';
import { formatNumber } from './ui/format';
import { TABS, isUpperFloor, render, type Regions, type Mode, type Tab, type UiState, type View } from './ui/render';
import { Scene3D, type Scene3DHandlers } from './ui/three/scene3d';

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

  const regions: Regions = {
    topbar: requireElement('topbar'),
    modebar: requireElement('modebar'),
    panel: requireElement('panel'),
    toast: requireElement('toast'),
  };
  const ui: UiState = {
    view: 'interior',
    inspectUid: null,
    tab: 'orders',
    mode: { kind: 'play' },
    toast: null,
    floaters: [],
    account: { username: user.username, sync: 'saved' },
    inspectRoomId: null,
    roomFloaters: [],
    fullscreen: document.fullscreenEnabled ? document.fullscreenElement !== null : null,
  };
  const localKey = userSaveKey(user.username);
  /** Hiệu ứng chờ chạy sau lần vẽ kế tiếp (cần vị trí mới nhất trên màn hình). */
  let pendingEffects: Array<() => void> = [];
  const afterRender = (effect: () => void): void => {
    pendingEffects.push(effect);
  };

  const sceneHost = requireElement('scene');
  const scene3d = createScene(sceneHost, {
    onTileClick: (x, y) => {
      if (ui.view === 'hotel') handleHotelClick(x, y);
      else if (ui.view === 'spa') handleSpaClick(x, y);
      else handleTileClick(x, y);
      tick();
    },
    onSlotClick: (zone, slot) => {
      handleSlotClick(zone, slot);
      tick();
    },
    onEditSign: () => editSign(),
    onMoveSign: (x) => {
      apply(updateSign(state, { x }));
      tick();
    },
  });

  /**
   * Điểm trên màn hình ứng với ô (x, y) trong cảnh 3D, để chạy hiệu ứng xu bay/pháo giấy.
   * Khi xem ngoại thất thì sàn bị mặt tiền che, nên không có điểm neo.
   */
  const fxTile = (x: number, y: number): Element | null => (ui.view === 'interior' ? (scene3d?.anchorAt(x, y) ?? null) : null);
  const dropAt = (x: number, y: number): void => scene3d?.dropIn(x, y);
  const dropAtSlot = (zone: ExteriorZone, slot: number): void => scene3d?.dropInSlot(zone, slot);
  const coinStat = (): Element | null => regions.topbar.querySelector('.stat--coins');

  /** Đồng xu bay từ bàn lên ô xu, ô xu nảy khi tới nơi. */
  function coinsFromTable(tableUid: string): void {
    const table = findItem(state, tableUid);
    const from = table && fxTile(table.x, table.y);
    const to = coinStat();
    if (from && to) flyCoin(from, to, () => bump(coinStat()));
    else bump(coinStat());
  }
  /** Đồng xu bay từ phòng vừa trả tiền lên ô xu (khi đang xem đúng tầng có phòng đó). */
  function coinsFromRoom(floor: 'hotel' | 'spa', roomId: string): void {
    const from = ui.view === floor ? (scene3d?.anchorAtRoom(floor, roomId) ?? null) : null;
    const to = coinStat();
    if (from && to) flyCoin(from, to, () => bump(coinStat()));
    else bump(coinStat());
  }

  /** Bấm một ô trên tầng 2: phòng bẩn thì tự dọn, phòng khác thì chọn để xem / mở / nâng hạng. */
  function handleHotelClick(x: number, y: number): void {
    if (!state.hotel) return;
    const slot = roomAt(hotelLayout(state.size), x, y);
    if (!slot) {
      ui.inspectRoomId = null;
      return;
    }
    const room = state.hotel.rooms[slot.id];
    const claimed = state.hotel.staff.some((s) => s.role === 'housekeeper' && s.task?.roomId === slot.id);
    if (room?.dirty && !claimed) {
      apply(cleanRoom(state, slot.id), '🧺 Đã dọn phòng.');
      return;
    }
    ui.inspectRoomId = ui.inspectRoomId === slot.id ? null : slot.id;
  }

  /** Bấm một ô trên tầng 3: suite chờ thay khăn thì tự thay, suite khác thì chọn để xem / mở / nâng hạng. */
  function handleSpaClick(x: number, y: number): void {
    if (!state.spa) return;
    const slot = suiteAt(hotelLayout(state.size), x, y);
    if (!slot) {
      ui.inspectRoomId = null;
      return;
    }
    const cabin = state.spa.cabins[slot.id];
    const claimed = state.spa.staff.some((s) => s.task?.cabinId === slot.id && (s.task.kind === 'to-towels' || s.task.kind === 'towels'));
    if (cabin?.dirty && !claimed) {
      apply(changeTowels(state, slot.id), '🧺 Đã thay khăn.');
      return;
    }
    ui.inspectRoomId = ui.inspectRoomId === slot.id ? null : slot.id;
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
      dropAt(x, y);
      // Đổi chỗ: món kia cũng vừa được dời về chỗ cũ.
      if (from && itemAt(state, from.x, from.y)) dropAt(from.x, from.y);
    });
    if (unreachableItems(state).size > blockedBefore) {
      showToast('⚠️ Có đồ bị chặn lối đi (🚫): nhân viên và khách không tới được. Hãy chừa đường đi nhé.');
    }
    return true;
  }

  /** Xoay bàn/đồ trang trí 90°. */
  function rotate(uid: string): void {
    apply(rotateItem(state, uid));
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
      } else if (event.kind === 'room-paid') {
        ui.roomFloaters.push({ floor: 'hotel', roomId: event.roomId, amount: event.amount, expiresAt: now + FLOATER_MS });
        afterRender(() => coinsFromRoom('hotel', event.roomId));
      } else if (event.kind === 'spa-paid') {
        ui.roomFloaters.push({ floor: 'spa', roomId: event.cabinId, amount: event.amount, expiresAt: now + FLOATER_MS });
        afterRender(() => coinsFromRoom('spa', event.cabinId));
      } else if (now - lastAngryToastAt > ANGRY_TOAST_COOLDOWN_MS) {
        lastAngryToastAt = now;
        showToast(
          event.kind === 'hotel-angry'
            ? '😠 Khách thuê phòng chờ ở quầy lâu quá nên bỏ về. Kiểm tra lễ tân nhé!'
            : event.kind === 'spa-angry'
              ? '😠 Cặp đôi nằm chờ massage lâu quá nên bỏ về. Thuê thêm kỹ thuật viên nhé!'
              : '😠 Có khách chờ lâu quá nên bỏ về. Thuê thêm phục vụ hoặc nấu thêm món nhé!',
        );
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
    ui.roomFloaters = ui.roomFloaters.filter((f) => f.expiresAt > now);
    if (ui.toast && ui.toast.expiresAt <= now) ui.toast = null;
    render(regions, state, ui, sky);
    scene3d?.sync(state, ui, sky);
    const effects = pendingEffects;
    pendingEffects = [];
    for (const effect of effects) effect();
  }

  /** Đặt xong / hủy đặt đồ: mua trong lúc sắp xếp thì quay lại sắp xếp, không thì về chơi. */
  function afterPlace(mode: Mode): Mode {
    return mode.kind === 'place' && mode.fromEdit ? { kind: 'edit', selectedUid: null } : { kind: 'play' };
  }

  /** Đang ở chế độ sắp xếp (kể cả đang đặt món vừa mua trong lúc sắp xếp). */
  function arranging(): boolean {
    return ui.mode.kind === 'edit' || (ui.mode.kind === 'place' && ui.mode.fromEdit === true);
  }

  function toggleArrange(): void {
    if (isUpperFloor(ui.view)) return;
    ui.inspectUid = null;
    ui.mode = arranging() ? { kind: 'play' } : { kind: 'edit', selectedUid: null };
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
        ui.mode = afterPlace(mode);
        afterRender(() => dropAt(x, y));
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
      if (trash && apply(pickUpTrash(state, trash.id), '🧹 Đã nhặt rác.')) afterRender(() => bump(fxTile(x, y)));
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
        ui.mode = afterPlace(mode);
        afterRender(() => dropAtSlot(zone, slot));
      }
      return;
    }
    if (mode.kind === 'edit') {
      const selected = mode.selectedUid ? state.exterior.find((e) => e.uid === mode.selectedUid) : undefined;
      if (selected && !item) {
        if (apply(moveExterior(state, selected.uid, slot))) {
          ui.mode = { kind: 'edit', selectedUid: null };
          afterRender(() => dropAtSlot(zone, slot));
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
    ui.inspectRoomId = null;
    // Tầng 2, 3 không có đặt/dời đồ tự do: về chế độ chơi.
    if (isUpperFloor(view)) ui.mode = { kind: 'play' };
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
          dropAt(item.x, item.y);
          confettiSmall(fxTile(item.x, item.y));
          return null;
        });
        break;
      }
      case 'rotate':
        if (dataset.uid) rotate(dataset.uid);
        break;
      case 'build-hotel':
        if (apply(buildHotel(state), '🏨 Đã xây tầng 2! Bấm vào một phòng để mở, rồi thuê lễ tân để đón khách.')) switchView('hotel');
        break;
      case 'open-room':
        if (dataset.room && apply(openRoom(state, dataset.room), `🛏️ Đã mở ${roomLabel(dataset.room).toLowerCase()}!`)) ui.inspectRoomId = dataset.room;
        break;
      case 'upgrade-room':
        if (dataset.room) apply(upgradeRoom(state, dataset.room), `⬆️ Đã nâng hạng ${roomLabel(dataset.room).toLowerCase()}!`);
        break;
      case 'clean-room':
        if (dataset.room) apply(cleanRoom(state, dataset.room), '🧺 Đã dọn phòng.');
        break;
      case 'inspect-room':
        if (dataset.room) {
          switchView('hotel');
          ui.inspectRoomId = dataset.room;
        }
        break;
      case 'close-room':
        ui.inspectRoomId = null;
        break;
      case 'build-spa':
        if (apply(buildSpa(state), '💆 Đã xây tầng 3 spa! Bấm vào một phòng để mở, rồi thuê kỹ thuật viên để đón khách.')) switchView('spa');
        break;
      case 'open-cabin':
        if (dataset.room && apply(openCabin(state, dataset.room), `💆 Đã mở ${cabinLabel(dataset.room).toLowerCase()}!`)) ui.inspectRoomId = dataset.room;
        break;
      case 'upgrade-cabin':
        if (dataset.room) apply(upgradeCabin(state, dataset.room), `⬆️ Đã nâng hạng ${cabinLabel(dataset.room).toLowerCase()}!`);
        break;
      case 'change-towels':
        if (dataset.room) apply(changeTowels(state, dataset.room), '🧺 Đã thay khăn.');
        break;
      case 'inspect-cabin':
        if (dataset.room) {
          switchView('spa');
          ui.inspectRoomId = dataset.room;
        }
        break;
      case 'toggle-special': {
        const on = !state.spa?.specialService;
        apply(toggleSpecialService(state), on ? '🔞 Đã bật dịch vụ đặc biệt.' : 'Đã tắt dịch vụ đặc biệt.');
        break;
      }
      case 'hire-therapist':
        if (isTherapistGender(dataset.gender)) {
          apply(hireTherapist(state, dataset.gender), dataset.gender === 'female' ? 'Đã thuê kỹ thuật viên nữ mới!' : 'Đã thuê kỹ thuật viên nam mới!');
        }
        break;
      case 'fire-therapist': {
        const member = state.spa?.staff.find((s) => s.id === dataset.staff);
        if (member && window.confirm(`Cho ${member.name} nghỉ việc? Tiền thuê không được hoàn lại.`)) apply(fireTherapist(state, member.id));
        break;
      }
      case 'hire-hotel':
        if (isHotelStaffRole(dataset.role)) apply(hireHotelStaff(state, dataset.role), 'Đã thuê nhân viên khách sạn mới!');
        break;
      case 'fire-hotel': {
        const member = state.hotel?.staff.find((s) => s.id === dataset.staff);
        if (member && window.confirm(`Cho ${member.name} nghỉ việc? Tiền thuê không được hoàn lại.`)) apply(fireHotelStaff(state, member.id));
        break;
      }
      case 'close-inspect':
        ui.inspectUid = null;
        break;
      case 'view':
        if (dataset.view === 'interior' || dataset.view === 'exterior' || dataset.view === 'hotel' || dataset.view === 'spa') switchView(dataset.view);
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
      case 'buy': {
        // Mua trong lúc sắp xếp: đặt xong thì vẫn ở chế độ sắp xếp.
        const fromEdit = arranging();
        if (isItemId(dataset.item)) {
          switchView('interior');
          ui.mode = { kind: 'place', defId: dataset.item, fromEdit };
        } else if (isExteriorId(dataset.item)) {
          switchView('exterior');
          ui.mode = { kind: 'place', defId: dataset.item, fromEdit };
        }
        break;
      }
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
        toggleArrange();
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
        ui.mode = afterPlace(ui.mode);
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

  // Phím R: xoay đồ đang chọn (khi sắp xếp) hoặc bàn đang xem.
  document.addEventListener('keydown', (event) => {
    const typing = event.target instanceof HTMLElement && event.target.closest('input, textarea, [contenteditable], dialog');
    if (event.key.toLowerCase() !== 'r' || typing || event.ctrlKey || event.metaKey || event.altKey) return;
    const uid = ui.mode.kind === 'edit' ? ui.mode.selectedUid : ui.mode.kind === 'play' ? ui.inspectUid : null;
    if (!uid || !findItem(state, uid)) return;
    event.preventDefault();
    rotate(uid);
    tick();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    ui.inspectUid = null;
    ui.inspectRoomId = null;
    ui.mode = afterPlace(ui.mode);
    tick();
  });

  // Phím E: bật/tắt chế độ sắp xếp nhà hàng.
  document.addEventListener('keydown', (event) => {
    const typing = event.target instanceof HTMLElement && event.target.closest('input, textarea, [contenteditable], dialog');
    if (event.key.toLowerCase() !== 'e' || typing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (isUpperFloor(ui.view)) return;
    event.preventDefault();
    toggleArrange();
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

/** Dựng cảnh 3D; nếu trình duyệt không có WebGL thì báo lỗi ngay trong khung cảnh (game vẫn chạy). */
function createScene(host: HTMLElement, handlers: Scene3DHandlers): Scene3D | null {
  try {
    return new Scene3D(host, handlers);
  } catch (error) {
    console.error('Không khởi tạo được cảnh 3D:', error);
    host.innerHTML =
      '<p class="scene3d__error">Trình duyệt này không hiển thị được đồ họa 3D (WebGL). Hãy bật tăng tốc phần cứng hoặc dùng trình duyệt khác.</p>';
    return null;
  }
}
