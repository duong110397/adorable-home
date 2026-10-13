import { api, ApiError } from '../net/api';
import { normalizeUsername, PASSWORD_MAX_LENGTH, validateCredentials, type PublicUser } from '../shared/api';
import { esc } from './format';

type AuthMode = 'login' | 'register';

export function renderMessage(root: HTMLElement, message: string, retry?: () => void): void {
  root.hidden = false;
  root.innerHTML = `<div class="auth"><div class="auth__card">
      <h1 class="auth__title">🍜 Nhà Hàng Vui Vẻ</h1>
      <p class="auth__notice">${esc(message)}</p>
      ${retry ? '<button class="btn auth__submit" data-auth="retry">Thử lại</button>' : ''}
    </div></div>`;
  root.querySelector('[data-auth="retry"]')?.addEventListener('click', retry ?? (() => undefined), { once: true });
}

/** Hiện màn hình đăng nhập/đăng ký; gọi `onAuthenticated` khi thành công. */
export function showAuthScreen(root: HTMLElement, onAuthenticated: (user: PublicUser) => void, notice?: string): void {
  let mode: AuthMode = 'login';
  root.hidden = false;

  const draw = (error: string | null = null, username = ''): void => {
    const isLogin = mode === 'login';
    root.innerHTML = `<div class="auth">
      <form class="auth__card" novalidate>
        <h1 class="auth__title">🍜 Nhà Hàng Vui Vẻ</h1>
        <p class="auth__subtitle">${isLogin ? 'Đăng nhập để vào nhà hàng của bạn' : 'Tạo tài khoản để lưu tiến trình'}</p>
        <nav class="tabs auth__tabs">
          <button type="button" class="tab" data-auth="login" aria-pressed="${isLogin}">Đăng nhập</button>
          <button type="button" class="tab" data-auth="register" aria-pressed="${!isLogin}">Đăng ký</button>
        </nav>
        ${notice && !error ? `<p class="auth__notice">${esc(notice)}</p>` : ''}
        <label class="field">
          <span>Tên đăng nhập</span>
          <input name="username" autocomplete="username" autocapitalize="none" spellcheck="false"
            maxlength="20" required value="${esc(username)}" />
          ${isLogin ? '' : '<small class="muted">3–20 ký tự: chữ thường không dấu, số hoặc _</small>'}
        </label>
        <label class="field">
          <span>Mật khẩu</span>
          <input name="password" type="password" maxlength="${PASSWORD_MAX_LENGTH}" required
            autocomplete="${isLogin ? 'current-password' : 'new-password'}" />
        </label>
        ${
          isLogin
            ? ''
            : `<label class="field">
                <span>Nhập lại mật khẩu</span>
                <input name="confirm" type="password" maxlength="${PASSWORD_MAX_LENGTH}" required autocomplete="new-password" />
              </label>`
        }
        <p class="auth__error" role="alert">${error ? esc(error) : ''}</p>
        <button class="btn auth__submit" type="submit">${isLogin ? 'Đăng nhập' : 'Tạo tài khoản'}</button>
      </form>
    </div>`;

    const form = root.querySelector('form');
    if (!form) return;
    root.querySelectorAll<HTMLButtonElement>('[data-auth]').forEach((button) => {
      button.addEventListener('click', () => {
        mode = button.dataset.auth === 'register' ? 'register' : 'login';
        draw(null, (form.elements.namedItem('username') as HTMLInputElement | null)?.value ?? '');
      });
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      void submit(form);
    });
    (form.elements.namedItem(username ? 'password' : 'username') as HTMLInputElement | null)?.focus();
  };

  const submit = async (form: HTMLFormElement): Promise<void> => {
    const field = (name: string) => (form.elements.namedItem(name) as HTMLInputElement | null)?.value ?? '';
    const username = normalizeUsername(field('username'));
    const password = field('password');

    const invalid = mode === 'register' ? validateCredentials(username, password) : !username || !password ? 'Hãy nhập tên đăng nhập và mật khẩu.' : null;
    if (invalid) return draw(invalid, username);
    if (mode === 'register' && password !== field('confirm')) return draw('Hai mật khẩu chưa khớp nhau.', username);

    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (button) {
      button.disabled = true;
      button.textContent = 'Đang xử lý…';
    }
    try {
      const { user } = mode === 'login' ? await api.login({ username, password }) : await api.register({ username, password });
      root.hidden = true;
      root.innerHTML = '';
      onAuthenticated(user);
    } catch (error) {
      draw(error instanceof ApiError ? error.message : 'Có lỗi xảy ra, vui lòng thử lại.', username);
    }
  };

  draw();
}
