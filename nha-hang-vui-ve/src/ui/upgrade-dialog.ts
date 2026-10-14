import { upgradeCost } from '../game/actions';
import { getItemDef, upgradesFor, type ItemDef, type ItemId } from '../game/data';
import { levelFromXp } from '../game/levels';
import type { GameState, PlacedItem } from '../game/state';
import { itemArt } from './art';
import { esc, formatNumber } from './format';

/** Mô tả ngắn công dụng của bàn/bếp để so sánh khi nâng cấp. */
export function itemPerks(def: ItemDef): string {
  if (def.kind === 'table') {
    const bonus = Math.round(def.payBonus * 100);
    return [bonus > 0 ? `Khách trả +${bonus}%` : 'Khách trả giá thường', def.beauty > 0 ? `✨ +${def.beauty}` : '']
      .filter(Boolean)
      .join(' · ');
  }
  if (def.kind === 'stove') return [`Nấu nhanh ×${def.cookSpeed}`, def.beauty > 0 ? `✨ +${def.beauty}` : ''].filter(Boolean).join(' · ');
  return `✨ +${def.beauty}`;
}

/**
 * Hộp chọn đồ cao cấp hơn để thay thế bàn/bếp đang đặt. Chỉ liệt kê đồ hạng cao hơn.
 * `onPick` trả về thông báo lỗi, hoặc `null` nếu đã nâng cấp.
 */
export function openUpgradeDialog(state: GameState, item: PlacedItem, onPick: (to: ItemId) => string | null): void {
  const current = getItemDef(item.defId);
  const level = levelFromXp(state.xp);
  const options = upgradesFor(item.defId)
    .map((to) => {
      const cost = upgradeCost(current, to);
      const locked = level < to.unlockLevel;
      const action = locked
        ? `<span class="lock">🔒 Cấp ${to.unlockLevel}</span>`
        : `<button class="btn" type="button" data-upgrade="${to.id}" ${state.coins < cost ? 'disabled' : ''}>⬆️ ${esc(formatNumber(cost))} xu</button>`;
      return `<li class="card${locked ? ' card--locked' : ''}">
        <span class="card__art">${itemArt(to.id)}</span>
        <span class="card__body">
          <span class="card__title">${esc(to.name)}</span>
          <span class="card__meta">${esc(itemPerks(to))}</span>
        </span>
        ${action}
      </li>`;
    })
    .join('');

  const dialog = document.createElement('dialog');
  dialog.className = 'sign-editor upgrade-dialog';
  dialog.setAttribute('aria-labelledby', 'upgrade-title');
  dialog.innerHTML = `
    <div class="sign-editor__form">
      <h2 id="upgrade-title">⬆️ Nâng cấp ${esc(current.name)}</h2>
      <div class="card upgrade-dialog__current">
        <span class="card__art">${itemArt(current.id)}</span>
        <span class="card__body">
          <span class="card__title">Đang dùng: ${esc(current.name)}</span>
          <span class="card__meta">${esc(itemPerks(current))}</span>
        </span>
      </div>
      ${
        options
          ? `<p class="muted">Chọn loại cao cấp hơn để thay ngay tại chỗ. Giá đã trừ 50% giá trị món cũ; khách đang ngồi, món đang nấu không bị ảnh hưởng.</p>
             <ul class="card-list">${options}</ul>`
          : '<p class="muted">👑 Đây đã là loại cao cấp nhất.</p>'
      }
      <p class="auth__error" role="alert"></p>
      <div class="actions"><button class="btn btn--ghost" type="button" data-upgrade="close">Đóng</button></div>
    </div>`;
  document.body.append(dialog);

  const errorEl = dialog.querySelector<HTMLElement>('.auth__error');
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) return dialog.close();
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-upgrade]') : null;
    if (!button || button.disabled) return;
    const choice = button.dataset.upgrade;
    if (choice === 'close') return dialog.close();
    const to = upgradesFor(item.defId).find((d) => d.id === choice);
    if (!to) return;
    const error = onPick(to.id);
    if (error && errorEl) errorEl.textContent = error;
    else dialog.close();
  });
  dialog.addEventListener('close', () => dialog.remove());
  dialog.showModal();
}
