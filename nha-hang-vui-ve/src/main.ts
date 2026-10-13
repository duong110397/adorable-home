import './style.css';
import { GUEST_SAVE_KEY, loadGame, userSaveKey } from './game/storage';
import { startGameApp } from './game-app';
import { api, ApiError } from './net/api';
import { chooseStartingProgress } from './progress';
import type { PublicUser } from './shared/api';
import { renderMessage, showAuthScreen } from './ui/auth';

function getStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Xin trình duyệt không tự xóa dữ liệu dự phòng khi thiếu dung lượng. */
function requestPersistentStorage(): void {
  navigator.storage?.persist?.().catch((error: unknown) => console.warn('Không xin được lưu trữ lâu dài:', error));
}

function requireElement(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el;
}

const storage = getStorage();
const authRoot = requireElement('auth');

function loadLocal(key: string) {
  if (!storage) return null;
  const result = loadGame(storage, key);
  return result.kind === 'loaded' ? result.state : null;
}

async function enterRestaurant(user: PublicUser): Promise<void> {
  renderMessage(authRoot, `Đang mở nhà hàng của ${user.username}…`);
  try {
    const { save } = await api.getSave();
    const progress = chooseStartingProgress({
      cloud: save,
      localBackup: loadLocal(userSaveKey(user.username)),
      guest: loadLocal(GUEST_SAVE_KEY),
      now: Date.now(),
    });
    authRoot.hidden = true;
    authRoot.innerHTML = '';
    startGameApp({ user, progress, storage });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      showAuthScreen(authRoot, (u) => void enterRestaurant(u), 'Phiên đăng nhập đã hết hạn, hãy đăng nhập lại.');
      return;
    }
    renderMessage(authRoot, error instanceof ApiError ? error.message : 'Không tải được tiến trình.', () => void boot());
  }
}

async function boot(): Promise<void> {
  renderMessage(authRoot, 'Đang kết nối…');
  try {
    const { user } = await api.me();
    await enterRestaurant(user);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      showAuthScreen(authRoot, (user) => void enterRestaurant(user));
      return;
    }
    renderMessage(authRoot, error instanceof ApiError ? error.message : 'Không kết nối được máy chủ.', () => void boot());
  }
}

requestPersistentStorage();
void boot();
