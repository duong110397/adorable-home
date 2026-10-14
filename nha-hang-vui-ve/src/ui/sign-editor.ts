import {
  normalizeSignText,
  SIGN_COLOR_LABELS,
  SIGN_COLORS,
  SIGN_ICONS,
  SIGN_TEXT_MAX,
  type Sign,
  type SignColor,
  type SignIcon,
} from '../game/sign';

export type SignDraft = Pick<Sign, 'text' | 'color' | 'icon'>;

/**
 * Hộp sửa biển hiệu dùng <dialog> riêng, không nằm trong vùng được vẽ lại mỗi tick,
 * nên ô nhập không bị mất chữ khi game đang chạy.
 * `onSave` trả về thông báo lỗi, hoặc `null` nếu đã lưu.
 */
export function openSignEditor(current: Sign, onSave: (draft: SignDraft) => string | null): void {
  const dialog = document.createElement('dialog');
  dialog.className = 'sign-editor';
  dialog.setAttribute('aria-labelledby', 'sign-editor-title');

  const colorOptions = SIGN_COLORS.map(
    (color) => `<label class="swatch" data-color="${color}" title="${SIGN_COLOR_LABELS[color]}">
      <input type="radio" name="color" value="${color}" ${color === current.color ? 'checked' : ''} />
      <span class="sr-only">${SIGN_COLOR_LABELS[color]}</span>
    </label>`,
  ).join('');
  const iconOptions = SIGN_ICONS.map(
    (icon) => `<label class="icon-choice">
      <input type="radio" name="icon" value="${icon}" ${icon === current.icon ? 'checked' : ''} />
      <span>${icon}</span>
    </label>`,
  ).join('');

  dialog.innerHTML = `
    <form method="dialog" class="sign-editor__form">
      <h2 id="sign-editor-title">🪧 Biển hiệu nhà hàng</h2>
      <div class="sign-editor__preview">
        <div class="shop-sign shop-sign--preview">
          <span class="shop-sign__board"><span class="shop-sign__icon"></span><span class="shop-sign__text"></span></span>
        </div>
      </div>
      <label class="field">
        <span>Tên nhà hàng <small class="muted sign-editor__count"></small></span>
        <input name="text" autocomplete="off" maxlength="48" required />
      </label>
      <fieldset class="sign-editor__group"><legend>Màu biển</legend><div class="swatches">${colorOptions}</div></fieldset>
      <fieldset class="sign-editor__group"><legend>Biểu tượng</legend><div class="icon-choices">${iconOptions}</div></fieldset>
      <p class="muted">💡 Muốn đổi chỗ treo biển? Kéo biển hiệu qua lại trên mặt tiền ngoài phố.</p>
      <p class="auth__error" role="alert"></p>
      <div class="actions">
        <button class="btn btn--ghost" type="button" data-sign="cancel">Hủy</button>
        <button class="btn" type="submit">Lưu biển hiệu</button>
      </div>
    </form>`;
  document.body.append(dialog);

  const form = dialog.querySelector('form');
  const input = dialog.querySelector<HTMLInputElement>('input[name="text"]');
  const preview = dialog.querySelector<HTMLElement>('.shop-sign--preview');
  const previewIcon = dialog.querySelector<HTMLElement>('.shop-sign--preview .shop-sign__icon');
  const previewText = dialog.querySelector<HTMLElement>('.shop-sign--preview .shop-sign__text');
  const count = dialog.querySelector<HTMLElement>('.sign-editor__count');
  const errorEl = dialog.querySelector<HTMLElement>('.auth__error');
  if (!form || !input || !preview || !previewIcon || !previewText || !count || !errorEl) throw new Error('Sign editor markup is incomplete');

  // Gán giá trị qua thuộc tính DOM (không nhúng tên người chơi vào HTML).
  input.value = current.text;

  const draft = (): SignDraft => {
    const data = new FormData(form);
    return {
      text: String(data.get('text') ?? ''),
      color: (data.get('color') as SignColor | null) ?? current.color,
      icon: (data.get('icon') as SignIcon | null) ?? current.icon,
    };
  };
  const refresh = () => {
    const { text, color, icon } = draft();
    const shown = normalizeSignText(text);
    previewText.textContent = shown || '…';
    previewIcon.textContent = icon;
    preview.dataset.color = color;
    count.textContent = `(${Array.from(shown).length}/${SIGN_TEXT_MAX})`;
  };

  form.addEventListener('input', refresh);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const error = onSave(draft());
    if (error) {
      errorEl.textContent = error;
      return;
    }
    dialog.close();
  });
  dialog.querySelector('[data-sign="cancel"]')?.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close(); // bấm ra ngoài hộp
  });
  dialog.addEventListener('close', () => dialog.remove());

  refresh();
  dialog.showModal();
  input.focus();
  input.select();
}
