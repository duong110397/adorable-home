import { moveExterior } from '../game/actions';
import { EXTERIOR_ZONES, getExteriorDef, isExteriorId, isValidSlot, type ExteriorZone } from '../game/exterior';
import { exteriorAt } from '../game/selectors';
import type { Sign } from '../game/sign';
import type { GameState } from '../game/state';
import { exteriorArt, treeArt } from './art';
import type { UiState } from './render';
import { skyMarkup } from './render';
import { mountSign, mountStreet, type SignHandlers } from './street';

/** Hàng (y) của từng khu trong hệ tọa độ kéo thả: 0 = tường mặt tiền, 1 = vỉa hè. */
export const ZONE_ROW: Readonly<Record<ExteriorZone, number>> = { wall: 0, ground: 1 };
export const zoneFromRow = (row: number): ExteriorZone => (row === 0 ? 'wall' : 'ground');

export interface ExteriorView {
  readonly root: HTMLElement;
  /** Vùng chứa các ô đặt đồ (để gắn kéo thả). */
  readonly slotsHost: HTMLElement;
  renderSign(sign: Sign): void;
  render(state: GameState, ui: UiState): void;
}

/**
 * Cảnh ngoại thất: bầu trời, mặt tiền tòa nhà (rộng theo số cột sàn), vỉa hè, lòng đường.
 * Ô đặt đồ là nút `data-action="ext-slot"` với data-x = cột, data-y = khu.
 */
export function mountExterior(root: HTMLElement, wallSign: HTMLElement | null, handlers: SignHandlers): ExteriorView {
  root.innerHTML = `
    <div class="sky ext__sky" aria-hidden="true">${skyMarkup()}</div>
    <div class="ext__row">
      <span class="ext__side-tree ext__side-tree--l" aria-hidden="true">${treeArt()}</span>
      <span class="ext__side-tree ext__side-tree--r" aria-hidden="true">${treeArt()}</span>
      <div class="ext-building">
        <div class="ext-roof" aria-hidden="true"><span class="roof__chimney"><i></i><i></i><i></i></span></div>
        <div class="ext-facade">
          <div class="ext-slots ext-slots--wall"></div>
          <div class="ext-awning" aria-hidden="true"></div>
          <div class="ext-front" aria-hidden="true"></div>
        </div>
      </div>
    </div>
    <div class="ext__street"></div>`;

  const facade = root.querySelector<HTMLElement>('.ext-facade');
  const wallSlots = root.querySelector<HTMLElement>('.ext-slots--wall');
  const front = root.querySelector<HTMLElement>('.ext-front');
  const street = root.querySelector<HTMLElement>('.ext__street');
  if (!facade || !wallSlots || !front || !street) throw new Error('Exterior markup is incomplete');

  const { sidewalk } = mountStreet(street);
  const groundSlots = document.createElement('div');
  groundSlots.className = 'ext-slots ext-slots--ground';
  sidewalk.append(groundSlots);
  const sign = mountSign(facade, handlers, wallSign);

  const slotEls: Record<ExteriorZone, HTMLButtonElement[]> = { wall: [], ground: [] };
  let width = 0;

  /** Dựng lại cửa sổ và các ô khi nhà hàng rộng thêm. */
  const build = (cols: number) => {
    width = cols;
    root.style.setProperty('--ecols', String(cols));
    front.innerHTML = Array.from({ length: cols }, (_, x) =>
      x === 0
        ? '<span class="ext-door"><i class="ext-door__glass"></i><i class="ext-door__open">MỞ CỬA</i></span>'
        : `<span class="ext-window${x % 3 === 1 ? ' ext-window--curtain' : ''}"><i></i></span>`,
    ).join('');
    for (const zone of EXTERIOR_ZONES) {
      const host = zone === 'wall' ? wallSlots : groundSlots;
      host.replaceChildren();
      slotEls[zone] = [];
      for (let x = 0; x < cols; x++) {
        if (!isValidSlot(zone, x, cols)) {
          // Lối vào trước cửa: thảm chào mừng, không đặt đồ.
          host.insertAdjacentHTML('beforeend', '<span class="ext-doormat">WELCOME</span>');
          continue;
        }
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.action = 'ext-slot';
        button.dataset.x = String(x);
        button.dataset.y = String(ZONE_ROW[zone]);
        host.append(button);
        slotEls[zone].push(button);
      }
    }
  };

  const lastHtml = new WeakMap<HTMLElement, string>();

  return {
    root,
    slotsHost: root,
    renderSign: (value) => sign.renderSign(value),
    render(state, ui) {
      if (state.size.width !== width) build(state.size.width);
      const placing = ui.mode.kind === 'place' && isExteriorId(ui.mode.defId) ? getExteriorDef(ui.mode.defId) : null;
      const selected = ui.mode.kind === 'edit' ? ui.mode.selectedUid : null;
      const selectedItem = selected ? state.exterior.find((e) => e.uid === selected) : undefined;

      for (const zone of EXTERIOR_ZONES) {
        for (const button of slotEls[zone]) {
          const slot = Number(button.dataset.x);
          const item = exteriorAt(state, zone, slot);
          const def = item && getExteriorDef(item.defId);
          const classes = ['ext-slot', `ext-slot--${zone}`];
          if (item) classes.push('ext-slot--filled', 'ext-slot--movable');
          if (item && item.uid === selected) classes.push('ext-slot--selected');
          if (!item && placing?.zone === zone) classes.push('ext-slot--target');
          if (!item && selectedItem && getExteriorDef(selectedItem.defId).zone === zone) classes.push('ext-slot--target');
          if (ui.drag?.over && ui.drag.over.x === slot && ui.drag.over.y === ZONE_ROW[zone]) {
            const ok = moveExterior(state, ui.drag.uid, slot).ok;
            classes.push(ok ? 'ext-slot--drop-ok' : 'ext-slot--drop-bad');
          }
          if (item && ui.drag?.uid === item.uid) classes.push('ext-slot--drag-source');

          const html = def ? exteriorArt(def.id) : '';
          if (lastHtml.get(button) !== html) {
            lastHtml.set(button, html);
            button.innerHTML = html;
          }
          const className = classes.join(' ');
          if (button.className !== className) button.className = className;
          const where = zone === 'wall' ? 'Tường mặt tiền' : 'Vỉa hè';
          const label = def ? `${where}, cột ${slot + 1}: ${def.name}` : `${where}, cột ${slot + 1}: trống`;
          if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label', label);
        }
      }
    },
  };
}
